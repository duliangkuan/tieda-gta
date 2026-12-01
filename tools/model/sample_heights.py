"""2020 remote-sensing estimates kept separate from surveyed heights."""
import concurrent.futures
import io
import json
import math
import sys
from pathlib import Path

from shapely.geometry import Point,shape
from shapely.ops import transform
from pyproj import Transformer
import requests
import numpy as np
HERE=Path(__file__).resolve().parents[2]/'build'/'source-refresh'/'atlas'
import tifffile
from extract_overture import save

def sample(campus,tile):
    url=f'https://zenodo.org/records/7923866/files/{tile}?download=1'
    def get(lo,n):
        r=requests.get(url,headers={'Range':f'bytes={lo}-{lo+n-1}','Accept-Encoding':'identity'},timeout=(7,19))
        r.raise_for_status()
        if r.status_code!=206 or len(r.content)!=n:raise ValueError('Range mismatch')
        return r.content
    head=get(0,131072)
    src=tifffile.TiffFile(io.BytesIO(head));p=src.pages[0]
    origin=p.tags['ModelTiepointTag'].value[3:5];res=p.tags['ModelPixelScaleTag'].value[:2]
    epsg=int(p.geotiff_tags['ProjectedCSTypeGeoKey'])
    project=Transformer.from_crs(4326,epsg,always_xy=True).transform
    field=json.loads((HERE/(campus+'.geojson')).read_text(encoding='utf8'))
    w,h=p.tilewidth,p.tilelength;nx=math.ceil(p.imagewidth/w)
    regions={};required=set()
    for row in field['features']:
        g=transform(project,shape(row['geometry']))
        if g.area<200:continue
        l,b,r,t=g.bounds
        col0=max(0,math.floor((l-origin[0])/res[0]));col1=min(p.imagewidth-1,math.floor((r-origin[0])/res[0]))
        row0=max(0,math.floor((origin[1]-t)/res[1]));row1=min(p.imagelength-1,math.floor((origin[1]-b)/res[1]))
        cells=[]
        for y in range(row0,row1+1):
            for x in range(col0,col1+1):
                if g.contains(Point(origin[0]+(x+.5)*res[0],origin[1]-(y+.5)*res[1])):
                    i=(y//h)*nx+x//w;cells.append((i,y%h,x%w))
        if len(cells)>=3:
            regions[row['id']]=cells;required.update(i for i,y,x in cells)
    def fetch(i):
        raw=get(p.dataoffsets[i],p.databytecounts[i])
        decoded=p.decode(raw,i)[0]
        return i,np.asarray(decoded).reshape(h,w)
    with concurrent.futures.ThreadPoolExecutor(3) as pool:data=dict(pool.map(fetch,required))
    counts=[0,0]
    for row in field['features']:
        cells=regions.get(row['id'],[])
        vals=[float(data[i][y,x]) for i,y,x in cells]
        valid=[v for v in vals if np.isfinite(v) and 1.8<=v<=180]
        if len(valid)<3 or len(valid)<len(vals)*.60:continue
        row['properties'].update(height_estimate_m=round(float(np.median(valid)),1),height_estimate_source='CNBH-10m 2020',height_estimate_pixels=len(valid))
        counts[0]+=1;counts[1]+=row['properties']['campus_position']=='inside'
    save(HERE/(campus+'.geojson'),field);print(campus,tile,'tiles',len(data),'estimated',counts,flush=True)

if __name__=='__main__':
    sample('main','CNBH10m_X115Y39.tif')
