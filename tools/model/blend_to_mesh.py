"""Export visual edits from a saved campus .blend to the game's mesh stream.

blender -b models/stdu-main-campus.blend --python-exit-code 1 \
  --python tools/model/blend_to_mesh.py -- --out build/edited/main-meshes.json.gz
"""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile

import bpy
import numpy as np


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from blender_export import read_meshes


def face_arrays(mesh):
    n = len(mesh.polygons)
    sizes = np.empty(n, dtype=np.int32)
    loops = np.empty(len(mesh.loops), dtype=np.int32)
    materials = np.empty(n, dtype=np.int32)
    mesh.polygons.foreach_get("loop_total", sizes)
    mesh.polygons.foreach_get("material_index", materials)
    mesh.loops.foreach_get("vertex_index", loops)
    return sizes, loops, materials


def source_name(obj):
    supplied = obj.get("campus_source_name")
    if supplied:
        return str(supplied)
    # In the published master a site-group Empty owns the base name, so
    # Blender names the mesh object .001. Its mesh datablock keeps the label.
    if obj.parent and obj.parent.name == obj.data.name and obj.name == obj.data.name + ".001":
        return obj.data.name
    return obj.name


def encode_object(obj, expected, palette_index, uids, required):
    group, part, uid = (str(obj.get(key, "")) for key in ("group", "part", "uid"))
    if not group or not part:
        raise ValueError(f"{obj.name}: set the group and part custom properties, or set skip_game_export=true on a modelling guide")
    if uid and uid not in uids:
        raise ValueError(f"{obj.name}: unknown building UID {uid}")
    floor = int(obj.get("floor_index", -1))
    if part == "室内" and ("floor_index" not in obj or (uid, floor) not in required):
        raise ValueError(f"{obj.name}: unmatched interior floor {(uid, floor)}")
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = obj.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    try:
        if not mesh or not mesh.vertices or not mesh.polygons:
            raise ValueError(f"{obj.name}: geometry contains no faces after modifiers")
        slot_map = []
        for slot in evaluated.material_slots:
            mat = slot.material
            key = mat.get("campus_palette", mat.name) if mat else None
            slot_map.append(palette_index.get(key, -1))
        positions = np.empty(3*len(mesh.vertices), dtype=np.float32)
        mesh.vertices.foreach_get("co", positions)
        world = np.asarray(evaluated.matrix_world, dtype=np.float64)
        vertices = np.round(positions.reshape(-1,3) @ world[:3,:3].T + world[:3,3], 3)
        if not np.isfinite(vertices).all():
            raise ValueError(f"{obj.name}: non-finite vertices")
        sizes, loops, slots = face_arrays(mesh)
        if not slot_map or slots.max() >= len(slot_map):
            raise ValueError(f"{obj.name}: assign a campus palette material to every face")
        ids = np.array(slot_map, dtype=np.int32)[slots]
        if np.any(ids < 0):
            raise ValueError(f"{obj.name}: an assigned material has no matching campus palette entry")
        if expected is not None and (
                source_name(obj) == expected["name"] and (group,part,uid,floor) ==
                (expected["group"],expected["part"],expected["uid"],expected["floor"])
                and len(vertices) == len(expected["v"]) and len(sizes) == len(expected["f"])
                and np.array_equal(vertices, expected["v"]) and np.array_equal(ids, expected["m"])
                and np.array_equal(sizes, [len(face) for face in expected["f"]])
                and np.array_equal(loops, np.fromiter((i for face in expected["f"] for i in face),
                                                      dtype=np.int32, count=len(loops)))):
            # Retain authored face order and integer/float spelling for untouched meshes.
            return expected, False

        mesh.calc_loop_triangles()
        count = len(mesh.loop_triangles)
        triangles = np.empty(3*count, dtype=np.int32)
        source_faces = np.empty(count, dtype=np.int32)
        mesh.loop_triangles.foreach_get("vertices",triangles)
        mesh.loop_triangles.foreach_get("polygon_index",source_faces)
        triangles = triangles.reshape(-1,3)
        if np.linalg.det(world[:3,:3]) < 0:
            triangles = triangles[:,[0,2,1]]
        return dict(name=expected["name"] if expected else obj.name,group=group,part=part,uid=uid,floor=floor,
                    v=vertices.tolist(),f=triangles.tolist(),m=ids[source_faces].tolist()), True
    finally:
        evaluated.to_mesh_clear()


def export(reference, tour, target):
    plan = json.loads(tour.read_text(encoding="utf-8-sig"))
    uids = {b["uid"] for b in plan["buildings"]}
    required = {(b["uid"],f) for b in plan["buildings"]
                for f in range(-b.get("basements",0),b["levels"])}
    candidates = [obj for obj in bpy.context.scene.objects if obj.type=="MESH" and not obj.get("skip_game_export",False)]
    objects = {obj.name:obj for obj in candidates}
    aliases = {source_name(obj):obj.name for obj in candidates if source_name(obj)!=obj.name}
    reader = read_meshes(reference)
    palette = next(reader)
    palette_index = {name:i for i,name in enumerate(palette)}
    seen, shells = set(),set()
    stats = {"unchanged":0,"edited_or_added":0,"removed":0}
    target.parent.mkdir(parents=True,exist_ok=True)
    tmp = None
    encoder = json.JSONEncoder(ensure_ascii=False,separators=(",",":"),allow_nan=False)
    try:
        with tempfile.NamedTemporaryFile(dir=target.parent,delete=False) as raw:
            tmp = Path(raw.name)
            with gzip.GzipFile(filename="",fileobj=raw,mode="wb",mtime=0,compresslevel=3) as zipped:
                stream = io.TextIOWrapper(zipped,encoding="utf-8",newline="\n")
                stream.write('{"materials":'+encoder.encode(palette)+',"items":[')
                count = 0
                def add(item, changed):
                    nonlocal count
                    if count: stream.write(",")
                    stream.write(encoder.encode(item))
                    count += 1
                    stats["edited_or_added" if changed else "unchanged"]+=1
                    if item["part"]=="室内":seen.add((item["uid"],item["floor"]))
                    elif item["part"]=="外壳":shells.add(item["uid"])
                for original in reader:
                    if not original.get("v") or not original.get("f"):
                        add(original,False)
                        continue
                    label=original["name"]
                    obj=objects.pop(label,None)
                    if obj is None and label in aliases:
                        obj=objects.pop(aliases[label],None)
                    if obj is None:
                        stats["removed"]+=1
                        continue
                    add(*encode_object(obj,original,palette_index,uids,required))
                for obj in sorted(objects.values(),key=lambda o:o.name):
                    add(*encode_object(obj,None,palette_index,uids,required))
                if required-seen or uids-shells:
                    raise ValueError(f"Missing floor(s) {sorted(required-seen)[:10]} or exterior(s) {sorted(uids-shells)[:10]}")
                stream.write("]}")
                stream.flush()
                stream.detach()
        reader.close()
        os.replace(tmp,target)
    finally:
        reader.close()
        if tmp and tmp.exists():tmp.unlink()
    print(json.dumps({"file":target.name,"sha256":hashlib.sha256(target.read_bytes()).hexdigest(),**stats}))


if __name__=="__main__":
    root=HERE.parents[1]
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,default=root/"build"/"edited"/"main-meshes.json.gz")
    parser.add_argument("--reference",type=Path,default=root/"data"/"campus"/"main-meshes.json.gz")
    parser.add_argument("--tour",type=Path,default=root/"data"/"campus"/"main-tour.json")
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    export(args.reference,args.tour,args.out)
