"""Extract full Overture building WKB through range reads on its public GeoParquet."""
import io
import json
import math
import os
import time
import urllib.parse
from shapely.geometry import shape
from collections import Counter
from pathlib import Path

import pyarrow.parquet as pq
import requests
from shapely import from_wkb
from shapely.affinity import scale
from shapely.geometry import mapping
from shapely.ops import unary_union

REPO = Path(__file__).resolve().parents[2]
HERE = REPO / 'build' / 'source-refresh' / 'atlas'
RELEASE = '2026-11-18.0'
ITEM = f'https://stac.overturemaps.org/{RELEASE}/buildings/building/00477/00477.json'

class RemoteFile(io.RawIOBase):
    def __init__(self, urls, length):
        self.urls = urls
        self.length = length
        self.offset = 0
        self.bytes_read = 0
        self.cache = {}
        self.session = requests.Session()
    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.offset
    def seek(self, n, whence=os.SEEK_SET):
        self.offset = (0 if whence==os.SEEK_SET else self.offset if whence==os.SEEK_CUR else self.length) + n
        return self.offset
    def read(self,n=-1):
        off=self.offset
        n=min(self.length-off, n if n>=0 else self.length)
        if n<=0:return b''
        if (off,n) not in self.cache:
            err=None
            for url in self.urls*3:
                try:
                    r=self.session.get(url,headers={'Range':f'bytes={off}-{off+n-1}','Accept-Encoding':'identity'},timeout=(8,42))
                    if r.status_code!=206 or len(r.content)!=n:raise IOError(f'{r.status_code}, received {len(r.content)}/{n}')
                    self.cache[(off,n)]=r.content;self.bytes_read+=len(r.content)
                    break
                except (requests.RequestException,IOError) as e:
                    err=e; time.sleep(.2)
            else:raise IOError(f'Cannot read {off}:{off+n} from either official mirror') from err
        self.offset+=n
        return self.cache[(off,n)]

def campus_boundary(key):
    survey=json.loads((REPO/'data'/'model-inputs'/key/'survey.geojson').read_text('utf-8'))
    return unary_union([shape(f['geometry']) for f in survey['features'] if f['properties'].get('kind')=='boundary'])

def metric_buffer(poly,metres):
    origin=poly.centroid.coords[0];sx=111320*math.cos(math.radians(origin[1]));sy=111132
    return scale(scale(poly,xfact=sx,yfact=sy,origin=origin).buffer(metres),xfact=1/sx,yfact=1/sy,origin=origin)

def intersects(a,b):return a[0]<=b[2] and a[2]>=b[0] and a[1]<=b[3] and a[3]>=b[1]
def feature_collection(features): return {'type':'FeatureCollection','features':features}
def save(path,value):
    temp=path.with_suffix(path.suffix+'.part');temp.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')),encoding='utf8');temp.replace(path)

def extract():
    HERE.mkdir(parents=True,exist_ok=True)
    info=json.loads((HERE/'00477.stac.json').read_text(encoding='utf8')) if (HERE/'00477.stac.json').exists() else requests.get(ITEM,timeout=20).json()
    save(HERE/'00477.stac.json',info)
    assets=info['assets']
    f=RemoteFile([assets[k]['href'] for k in ('azure','aws')],assets['aws']['file:size'])
    parquet=pq.ParquetFile(f,pre_buffer=True)
    print('schema',parquet.schema_arrow.names,flush=True)
    sample=parquet.metadata.row_group(0);indexes={sample.column(k).path_in_schema:k for k in range(sample.num_columns)}
    polys={key:campus_boundary(key) for key in ('main',)}
    buffers={k:metric_buffer(p,110) for k,p in polys.items()}
    for k,poly in polys.items():save(HERE/f'{k}-boundary.geojson',feature_collection([{'type':'Feature','properties':{'campus':k,'source':'OpenStreetMap','license':'ODbL-1.0','osm_object':'relation/7125713'},'geometry':mapping(poly)}]))
    groups=[]
    for i in range(parquet.num_row_groups):
        rg=parquet.metadata.row_group(i)
        bounds=tuple(getattr(rg.column(indexes['bbox.'+k]).statistics,stat) for k,stat in [('xmin','min'),('ymin','min'),('xmax','max'),('ymax','max')])
        if any(intersects(bounds,b.bounds) for b in buffers.values()):groups.append(i)
    print('intersecting row groups',groups,'footer bytes',f.bytes_read,flush=True)
    fields=[k for k in ['id','geometry','bbox','names','sources','height','num_floors','min_height','min_floor','class','subtype','level','version','has_parts'] if k in parquet.schema_arrow.names]
    outputs={k:[] for k in polys}
    for i in groups:
        small=parquet.read_row_group(i,columns=['bbox']).to_pydict()['bbox']
        keep=[j for j,b in enumerate(small) if any(intersects([b['xmin'],b['ymin'],b['xmax'],b['ymax']],a.bounds) for a in buffers.values())]
        if not keep:continue
        table=parquet.read_row_group(i,columns=fields).take(keep)
        for row in table.to_pylist():
            g=from_wkb(row['geometry'])
            for k,b in buffers.items():
                if not b.intersects(g):continue
                sources=row.get('sources') or []
                main_source=next((s for s in sources if s.get('property','') in ('','/geometry')),next(iter(sources),{}))
                name=(row.get('names') or {}).get('primary')
                data={'id':row['id'],'kind':'building','source':main_source.get('dataset') or main_source.get('resource') or 'Overture Maps','name':name,'height_m':row.get('height'),'levels':row.get('num_floors'),'confidence':'community-mapped' if 'OpenStreetMap' in str(main_source) else 'image-derived, unverified','campus_position':'inside' if polys[k].covers(g.representative_point()) else 'crosses-boundary' if polys[k].intersects(g) else 'buffer','sources':sources,'class':row.get('class'),'subtype':row.get('subtype'),'has_parts':row.get('has_parts')}
                if not g.is_valid:data['geometry_warning']='source polygon is not simple'
                outputs[k].append({'type':'Feature','id':row['id'],'properties':data,'geometry':mapping(g)})
        print('processed group',i,'candidates',len(keep),'network bytes',f.bytes_read,flush=True)
    for k,features in outputs.items():
        if len(features)!=len({f['id'] for f in features}):raise ValueError('Duplicate GERS id')
        if not features:raise ValueError('No source geometry for '+k)
        save(HERE/(k+'.geojson'),feature_collection(features))
        print(k,'total',len(features),Counter(f['properties']['campus_position'] for f in features), 'height',sum(f['properties']['height_m'] is not None for f in features),'levels',sum(f['properties']['levels'] is not None for f in features),'names',sum(bool(f['properties']['name']) for f in features),flush=True)
    print('transferred',f.bytes_read,'bytes from',f.length,'byte file',flush=True)

if __name__=='__main__':extract()
