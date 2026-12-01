from pathlib import Path
import sys
import bpy
import json

args=sys.argv[sys.argv.index('--')+1:]
if len(args)!=2: raise SystemExit('Expected -- MODEL_DATA_DIR REPORT_FILE')
out=Path(args[0]); report_file=Path(args[1]); t=json.loads((out/'main-tour.json').read_text('utf-8'))
meshes=[o for o in bpy.data.objects if o.type=='MESH']
ids={o.get('uid') for o in meshes}
expected={(b['uid'],floor) for b in t['buildings'] for floor in range(-b.get('basements',0),b['levels'])}
actual={(o.get('uid'),o.get('floor_index')) for o in meshes if 'floor_index' in o}
assert all(b['uid'] in ids for b in t['buildings']) and expected<=actual
assert bpy.context.scene.unit_settings.system=='METRIC'
assert bpy.context.scene.camera and bpy.data.texts.get('阅读我 · 校园模型说明')
images=[im.name for im in bpy.data.images if im.filepath or im.packed_file]
assert not bpy.data.libraries and not images, 'Expected the published geometry-only master with no linked asset libraries or image files'
report={'ok':True,'blender':bpy.app.version_string,'building_ids':len(t['buildings']),'unique_floors':len(expected),'mesh_objects':len(meshes),'polygons':sum(len(o.data.polygons) for o in meshes),'materials':len(bpy.data.materials),'file':Path(bpy.data.filepath).name,'units':'m, Z up','linked_libraries':len(bpy.data.libraries),'external_or_packed_images':len(images)}
report_file.parent.mkdir(parents=True,exist_ok=True)
report_file.write_text(json.dumps(report,ensure_ascii=False,indent=2),'utf-8')
print(report)
