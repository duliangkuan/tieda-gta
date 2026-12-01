"""Export the main campus from its Z-up, east/north/metres mesh stream with Blender 4.x.

blender -b --factory-startup --python-exit-code 1 --python blender_export.py -- BUILD_DIR OUT_DIR
"""

import array
import gzip
import json
import math
import os
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Vector


class JsonStream:
    """Consume one complete item at a time. Only the largest individual mesh stays in memory."""

    def __init__(self, file):
        self.file = file
        self.buffer = ""
        self.decoder = json.JSONDecoder()

    def peek(self):
        while not self.buffer.lstrip():
            self.buffer = self.file.read(512 * 1024)
            if not self.buffer:
                return ""
        self.buffer = self.buffer.lstrip()
        return self.buffer[0]

    def take(self, delimiter):
        if self.peek() != delimiter:
            raise ValueError(f"Expected {delimiter!r} in mesh stream")
        self.buffer = self.buffer[1:]

    def value(self):
        self.peek()
        while True:
            try:
                value, after = self.decoder.raw_decode(self.buffer)
                self.buffer = self.buffer[after:]
                return value
            except json.JSONDecodeError:
                chunk = self.file.read(max(512 * 1024, len(self.buffer)))
                if not chunk:
                    raise
                self.buffer += chunk


def read_meshes(path):
    with gzip.open(path, "rt", encoding="utf-8") as stream:
        reader = JsonStream(stream)
        reader.take("{")
        if reader.value() != "materials":
            raise ValueError("Expected materials before items")
        reader.take(":")
        yield reader.value()
        reader.take(",")
        if reader.value() != "items":
            raise ValueError("Expected an items array")
        reader.take(":")
        reader.take("[")
        while reader.peek() != "]":
            yield reader.value()
            if reader.peek() != "]":
                reader.take(",")
        reader.take("]")
        reader.take("}")
        if reader.peek():
            raise ValueError("Unexpected trailing data")


def collection(name, parent):
    node = bpy.data.collections.new(name)
    parent.children.link(node)
    return node


def empty(name, owner, parent=None, location=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    owner.objects.link(obj)
    obj.parent = parent
    obj.location = location
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.35
    return obj


def assign(obj, metadata, keys):
    for key in keys:
        value = metadata.get(key)
        if value is None or value == "":
            continue
        if isinstance(value, (str, int, float, bool)):
            obj[key] = value
        elif isinstance(value, (dict, list, tuple)):
            obj[key] = json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def materials(palette):
    result = []
    for name, value in palette.items():
        raw = value.lstrip("#")
        if len(raw) != 6:
            raise ValueError(f"Invalid sRGB colour {value!r}")
        srgb = [int(raw[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
        rgb = [s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4 for s in srgb]
        mat = bpy.data.materials.new(name)
        mat.diffuse_color = (*rgb, 1.0)
        mat.use_nodes = True
        shader = mat.node_tree.nodes.get("Principled BSDF")
        shader.inputs["Base Color"].default_value = (*rgb, 1.0)
        shader.inputs["Roughness"].default_value = (
            0.37 if name in ("玻璃", "水面", "泳池") else 0.79
        )
        mat["srgb_hex"] = "#" + raw
        result.append(mat)
    return result


def mesh_object(item, palette, owner, parent, parent_origin):
    name = item["name"]
    vertices = item["v"]
    faces = item["f"]
    mat_ids = item["m"]
    if not vertices or not faces:
        return None
    if len(faces) != len(mat_ids):
        raise ValueError("Material count differs from face count: " + name)
    # Keep the local origin at the actual footprint centre and the bottom of each editable part.
    low = [min(p[axis] for p in vertices) for axis in range(3)]
    high = [max(p[axis] for p in vertices) for axis in range(3)]
    anchor = ((low[0] + high[0]) * 0.5, (low[1] + high[1]) * 0.5, low[2])
    local = [(x - anchor[0], y - anchor[1], z - anchor[2]) for x, y, z in vertices]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(local, [], faces)
    used = sorted(set(mat_ids))
    if used[0] < 0 or used[-1] >= len(palette):
        raise ValueError("Invalid material index: " + name)
    remap = {m: i for i, m in enumerate(used)}
    for index in used:
        mesh.materials.append(palette[index])
    mesh.polygons.foreach_set("material_index", array.array("i", (remap[k] for k in mat_ids)))
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    owner.objects.link(obj)
    obj.parent = parent
    obj.location = tuple(anchor[k] - parent_origin[k] for k in range(3))
    assign(obj, item, ("uid", "group", "part"))
    if item.get("part") == "室内":
        floor = item["floor"]
        obj["floor_index"] = floor
        obj["floor_label"] = f"{floor+1}F" if floor >= 0 else f"B{-floor}"
        obj["layout_note"] = "室内分区、隔墙和陈设按用途生成。楼层资料依据见上级建筑对象。"
    return obj


def presentation(scene, owner, bounds, max_height):
    xmin, ymin, xmax, ymax = bounds
    span = max(xmax - xmin, ymax - ymin, max_height, 12.0)
    target = Vector(((xmin + xmax) / 2, (ymin + ymax) / 2, max_height * 0.17))
    direction = Vector((0.76, -1.24, 1.13)).normalized()
    rotation = (-direction).to_track_quat("-Z", "Y")
    camdata = bpy.data.cameras.new("全校鸟瞰 · 正交")
    camera = bpy.data.objects.new(camdata.name, camdata)
    owner.objects.link(camera)
    camera.location = target + direction * span * 2.5
    camera.rotation_euler = rotation.to_euler()
    camdata.type = "ORTHO"
    right = rotation @ Vector((1, 0, 0))
    up = rotation @ Vector((0, 1, 0))
    corners = [
        Vector((x, y, z)) - target
        for x in (xmin, xmax)
        for y in (ymin, ymax)
        for z in (-4, max_height)
    ]
    aspect = 16 / 9
    camdata.ortho_scale = 2.1 * max(
        max(abs(c.dot(right)) for c in corners), aspect * max(abs(c.dot(up)) for c in corners)
    )
    camdata.clip_start = 0.1
    camdata.clip_end = span * 12
    scene.camera = camera
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.view_settings.view_transform = "Standard"
    if not scene.world:
        scene.world = bpy.data.worlds.new("沙盘背景")
    scene.world.color = (0.37, 0.39, 0.37)
    style = scene.display.shading
    style.color_type = "MATERIAL"
    style.light = "STUDIO"
    style.show_shadows = True
    style.show_cavity = True
    style.cavity_type = "WORLD"
    style.background_type = "WORLD"
    # The blend opens already framed. Its camera also provides a repeatable overview render.
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            space = area.spaces.active
            space.shading.color_type = "MATERIAL"
            space.shading.light = "STUDIO"
            space.shading.show_cavity = True
            space.shading.cavity_type = "WORLD"
            space.shading.show_shadows = True
            space.shading.background_type = "WORLD"
            space.overlay.show_floor = False
            space.overlay.show_axis_x = False
            space.overlay.show_axis_y = False
            space.overlay.show_extras = False
            space.clip_start = 0.06
            space.clip_end = span * 14
            space.region_3d.view_rotation = rotation
            space.region_3d.view_location = target
            space.region_3d.view_distance = camdata.ortho_scale * 0.94
            space.region_3d.view_perspective = "ORTHO"


def export(build, out):
    tour = json.loads((build / "main-tour.json").read_text(encoding="utf-8-sig"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "铁大本部校园"
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.length_unit = "METERS"
    main = collection("石家庄铁道大学 · 本部校区", scene.collection)
    root = empty("铁大本部校园", main)
    assign(root, tour, ("title", "origin", "bounds", "crs", "boundsArea"))
    root["units"] = "metres"
    root["axes_blender"] = "+X east, +Y north, +Z elevation"
    root["accuracy"] = "校园复原沙盘。几何来源、楼高、入口和室内依据保存在各建筑属性中。"
    root["attribution"] = (
        "© OpenStreetMap contributors (ODbL 1.0). Overture Maps Foundation; Qian Shi et al., East Asian buildings (CC BY 4.0), DOI:10.5281/zenodo.8174931. Selected heights derived from Wanben Wu, CNBH-10 m (2020), DOI:10.5281/zenodo.7923866, CC BY 4.0. Original geometry simplified or reconstructed; see individual building notes."
    )
    root["source_information"] = (
        "https://www.openstreetmap.org/copyright · https://docs.overturemaps.org/attribution/ · https://doi.org/10.5281/zenodo.8174931 · https://doi.org/10.5281/zenodo.7923866"
    )
    scene_items = collection("场地与景观", main)
    building_items = collection("建筑索引", main)
    view_tools = collection("展示设置", scene.collection)
    buildings = {}
    for b in tour.get("buildings", []):
        uid = b["uid"]
        title = f"{uid} · {b['name']}"
        coll = collection(title, building_items)
        c = b.get("center") or (0, 0)
        origin = (c[0], c[1], float(b.get("zbase", 0)))
        node = empty(title, coll, root, origin)
        assign(
            node,
            b,
            (
                "uid",
                "name",
                "usage",
                "height",
                "height_basis",
                "levels",
                "levels_basis",
                "vertical_basis",
                "basements",
                "source",
                "confidence",
                "origin_id",
                "entrance_basis",
                "interior_basis",
                "floor_uses",
                "storey_basis",
                "name_basis",
                "geometry_basis",
                "source_url",
                "source_urls",
                "source_notes",
                "evidence",
                "interior_note",
                "area_m2",
            ),
        )
        if "interior_basis" not in node:
            node["interior_basis"] = "房间、家具与流线为按用途生成的示意布局。"
        if "door" in b:
            node["model_entrance_xy"] = list(b["door"])
        node["room_count_modelled"] = len(b.get("rooms", []))
        buildings[uid] = (coll, node, origin, {})
    scene_groups = {}
    reader = read_meshes(build / "main-meshes.json.gz")
    palette = materials(next(reader))
    count = 0
    interior_count = 0
    face_count = 0
    max_height = 0
    for item in reader:
        if not item.get("v") or not item.get("f"):
            continue
        uid = item.get("uid")
        group = item.get("group") or "其他"
        if uid:
            if uid not in buildings:
                raise ValueError(f"Missing building metadata: {uid}")
            owner, node, center, groups = buildings[uid]
            if group not in groups:
                groups[group] = empty(f"{uid} · {group}", owner, node)
            parent = groups[group]
        else:
            if group not in scene_groups:
                coll = collection(group, scene_items)
                scene_groups[group] = (coll, empty(group, coll, root))
            owner, parent = scene_groups[group]
            center = (0, 0, 0)
        mesh_object(item, palette, owner, parent, center)
        count += 1
        face_count += len(item["f"])
        interior_count += item.get("part") == "室内"
        max_height = max(max_height, max(p[2] for p in item["v"]))
    if not count:
        raise ValueError("No mesh objects in source")
    root["meshes"] = count
    root["floors_modelled"] = interior_count
    root["buildings"] = len(buildings)
    presentation(scene, view_tools, tour["bounds"], max_height)
    note = bpy.data.texts.new("阅读我 · 校园模型说明")
    note.write(
        f"""石家庄铁道大学 · 本部校园\n\n打开文件时为材质色鸟瞰。可在右侧“建筑索引”选中建筑，再展开外壳、屋顶和室内组。隐藏屋顶或上层对象可以查看下一层。各楼层均为可编辑网格。B1 指地下一层。\n\n场景单位为米。Blender 中 X 向东，Y 向北，Z 向上。投影和场地原点见顶层对象。GLB 保留建筑和楼层的父子关系、材质与自定义属性，并转换为 glTF 的 Y 向上坐标。\n\n共有 {len(buildings)} 个建筑索引，{count} 个可编辑网格，{interior_count} 个室内楼层对象。\n\n在建筑对象的自定义属性中可以查看来源、置信度、楼高与入口依据。室内按建筑用途和外轮廓生成，以交互导览为目的。历史全景与公开资料用作观察和核对，公开照片和全景原图未嵌入材质。\n\n"""
        + root["attribution"]
        + "\n"
        + root["source_information"]
        + "\n"
    )
    bpy.context.view_layer.update()
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".campus-export-", dir=out) as tmp:
        tmp = Path(tmp)
        blend = tmp / "stdu-main-campus.blend"
        glb = tmp / "stdu-main-campus.glb"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True, check_existing=False)
        opts = dict(
            filepath=str(glb),
            export_format="GLB",
            export_yup=True,
            export_extras=True,
            export_animations=False,
            export_cameras=False,
            export_lights=False,
            export_materials="EXPORT",
            export_texcoords=False,
            export_normals=True,
        )
        allowed = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
        status = bpy.ops.export_scene.gltf(**{k: v for k, v in opts.items() if k in allowed})
        if "FINISHED" not in status or not glb.is_file() or not blend.is_file():
            raise RuntimeError("Missing Blender or GLB output")
        for p in (blend, glb):
            os.replace(p, out / p.name)
    print(
        f"Campus export complete: {len(buildings)} buildings, {count} meshes, {interior_count} floor objects, {face_count} polygons.",
        flush=True,
    )


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(args) != 2:
        raise SystemExit("Expected -- BUILD_DIR OUT_DIR")
    export(Path(args[0]).resolve(), Path(args[1]).resolve())
