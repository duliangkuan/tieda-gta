from pathlib import Path
from collections import Counter
import struct
import sys
import json
ROOT=Path(__file__).resolve().parents[2]
def read(path):return json.loads(path.read_text(encoding='utf-8'))

def audit(glb):
    raw=glb.read_bytes();magic,version,length=struct.unpack_from('<4sII',raw)
    assert (magic,version,length)==(b'glTF',2,len(raw))
    n,k=struct.unpack_from('<II',raw,12);assert k==0x4e4f534a
    g=json.loads(raw[20:20+n]); nodes=g['nodes'];meta=read(ROOT/'data'/'campus'/'main-tour.json')
    assert all('uri' not in b for b in g['buffers'])
    assert sum('mesh' in o for o in nodes)==len(g['meshes'])
    uids={x['uid'] for x in meta['buildings']}
    represented={o.get('extras',{}).get('uid') for o in nodes if 'mesh' in o}
    assert uids<=represented and len(g['materials'])>=20
    exported_floors={(o.get('extras',{}).get('uid'),o.get('extras',{}).get('floor_index')) for o in nodes if 'floor_index' in o.get('extras',{})}
    required_floors={(b['uid'],i) for b in meta['buildings'] for i in range(-b.get('basements',0),b['levels'])}
    assert required_floors<=exported_floors,required_floors-exported_floors
    stats={'ok':True,'file':glb.name,'byte_length':len(raw),'glTF':'2.0','number_of_nodes':len(nodes),'meshes':len(g['meshes']),'materials':len(g['materials']),'building_ids':len(uids),'storeys':len(required_floors),'buffers':len(g['buffers']),'standalone':True}
    print(json.dumps(stats,ensure_ascii=False,indent=2))
if __name__=='__main__':audit(Path(sys.argv[1]))
