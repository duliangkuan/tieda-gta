"""Compile outdoor OSM survey (WGS84). Run beside downloaded map extract."""
import json
import argparse
import gzip
import re
from pathlib import Path
from collections import Counter
from xml.etree import ElementTree as ET
from shapely.geometry import shape, mapping, Point, LineString, Polygon, box
from shapely.ops import polygonize, unary_union, transform
from shapely.affinity import affine_transform
from pyproj import Transformer, Geod


repo = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--osm', type=Path, default=repo/'data/model-inputs/main/osm-snapshot.osm.gz')
parser.add_argument('--out', type=Path, default=repo/'build/model-survey/survey.geojson')
args = parser.parse_args()
args.out.parent.mkdir(parents=True,exist_ok=True)
with (gzip.open(args.osm, 'rb') if args.osm.suffix == '.gz' else args.osm.open('rb')) as handle:
    tree = ET.parse(handle)
nodes = {n.get('id'): (float(n.get('lon')),float(n.get('lat'))) for n in tree.findall('node')}
ways = {w.get('id'): w for w in tree.findall('way')}
def coords(w):
    return [nodes[n.get('ref')] for n in w.findall('nd')]
def tags(w):
    return {t.get('k'):t.get('v') for t in w.findall('tag')}
relation = next(r for r in tree.findall('relation') if r.get('id') == '7125713')
edge = unary_union(list(polygonize([LineString(coords(ways[m.get('ref')])) for m in relation.findall('member') if m.get('role') == 'outer'])))
assert edge.geom_type == 'Polygon' and edge.is_valid
metric = Transformer.from_crs(4326,32650,always_xy=True).transform
geographic = Transformer.from_crs(32650,4326,always_xy=True).transform
items = []
def emit(fid, geom, kind, name, source, confidence, **extra):
    assert geom.is_valid, fid
    properties = dict(kind=kind,name=name,source=source,confidence=confidence,**extra)
    items.append(dict(type='Feature',id=fid,geometry=mapping(geom),properties=properties))
emit('osm-relation-7125713',edge,'boundary','石家庄铁道大学（校本部）','OSM','high',osm_id=7125713,osm_type='relation',osm_url='https://www.openstreetmap.org/relation/7125713',area_m2=round(transform(metric,edge).area))

def classify(t):
    if t.get('building','no') != 'no': return 'building', t['building']
    if 'highway' in t: return 'road',t['highway']
    if t.get('natural') == 'water' or t.get('amenity') == 'fountain' or t.get('leisure') == 'swimming_pool':
        return 'water',t.get('water') or t.get('leisure') or t.get('amenity') or 'water'
    if t.get('leisure') in ('pitch','track'): return 'pitch',t.get('sport') or t['leisure']
    if t.get('landuse') in ('grass','forest','meadow','recreation_ground') or t.get('leisure') in ('park','garden') or t.get('natural') in ('wood','scrub','grassland'):
        return 'green',t.get('landuse') or t.get('leisure') or t.get('natural')
    if t.get('place') == 'square' or t.get('amenity') in ('parking','parking_space'): return 'plaza',t.get('place') or t['amenity']
    return '', ''

def basic_teaching_masses(footprint):
    # The footprint is H-shaped: two east-west bars with a narrow central connection.
    # Clip the north/south/local-X divisions against the actual measured polygons.
    import math
    c=footprint.centroid
    u,v=.975,-.22
    mag=math.hypot(u,v);u/=mag;v/=mag
    local=affine_transform(footprint,[u,v,-v,u,-c.x*u-c.y*v,c.x*v-c.y*u])
    zones=[]
    definitions=[
      ('北侧高层主体',-100,5.3,100,100,81,19,'主体81米/地上19层来自建筑研究，北侧位置由校方航拍与OSM双横翼轮廓校验'),
      ('南侧西翼',-100,-100,-7.7,5.3,29,7,'官网航拍06正面窗列估约7层；29米是典型4.1米层高推算'),
      ('南侧东翼',11.8,-100,100,5.3,29,7,'官网航拍06正面窗列估约7层；29米是典型4.1米层高推算'),
      ('南侧中央玻璃门厅与连接体',-7.7,-100,11.8,5.3,29,7,'入口居中、玻璃面和弧顶由官网航拍06确认，范围和顶部高度近似')
    ]
    for label,left,bottom,right,top,h,lv,basis in definitions:
        clipped=local.intersection(box(left,bottom,right,top))
        polys=[clipped] if clipped.geom_type=='Polygon' else list(clipped.geoms)
        for poly in polys:
            if poly.area<.75:continue
            wgs=transform(geographic,affine_transform(poly,[u,-v,v,u,c.x,c.y]))
            zones.append(dict(name=label,ring=[[round(x,8),round(y,8)] for x,y in wgs.exterior.coords],height_m=h,levels=lv,basis=basis))
    return zones

for ident,w in ways.items():
    t = tags(w)
    kind,subtype = classify(t)
    if not kind: continue
    xy = coords(w)
    if len(xy)<2: continue
    if kind == 'road': raw = LineString(xy)
    elif len(xy)>=4 and xy[0]==xy[-1]: raw = Polygon(xy)
    else: continue
    if not raw.is_valid: raw=raw.buffer(0)
    if not raw.intersects(edge): continue
    geom = raw.intersection(edge)
    expect='LineString' if kind=='road' else 'Polygon'
    if geom.geom_type.startswith('Multi') or geom.geom_type=='GeometryCollection':
        pieces=[part for part in geom.geoms if part.geom_type==expect]
    else: pieces=[geom] if geom.geom_type==expect else []
    for i,part in enumerate(pieces):
        if part.is_empty:continue
        projected=transform(metric,part)
        if kind=='road' and projected.length < 1.0 or kind!='road' and projected.area < .75:continue
        more=dict(osm_type='way',osm_id=int(ident),osm_url='https://www.openstreetmap.org/way/'+ident,subtype=subtype)
        more.update({k:t[k] for k in ('building','highway','surface','sport','amenity','leisure','landuse','name:en','name:zh','width','maxspeed') if k in t})
        if kind=='building':
            more.update(height_m=None,levels=None)
            if re.fullmatch(r'\d+(?:\.\d+)?\s*m?',t.get('height','')): more['height_m']=float(t['height'].strip().rstrip('m'))
            if re.fullmatch(r'\d+',t.get('building:levels','')): more['levels']=int(t['building:levels'])
            more['footprint_m2']=round(projected.area,1)
            if ident=='545622746':
                reference='https://www.labxing.com/files/lab_publications/996-1585042957-tUqFZQ2w.pdf'
                more.update(height_m=81,levels=19,underground_levels=2,
                            height_source='高力强等《基于运行数据的高校绿色建筑节能潜力分析》第一节',
                            levels_source='高力强等，基础教学楼运行数据研究，第一节',
                            reference=reference,
                            mass_zones=basic_teaching_masses(projected),
                            note='北侧高层主体81米/19层；南面双低翼约7层、中央玻璃门厅为公开VR航拍辨读，分区及裙房高度近似。')
        name=t.get('name','')
        if ident=='545660905':name='图书馆';more['name_basis']='OSM amenity=library and university VR scene 15'
        emit('osm-way-'+ident+('-'+str(i+1) if len(pieces)>1 else ''),part,kind,name,'OSM','mapped',**more)

def landmark_way(ident,name,role,confidence='high'):
    way=ways[str(ident)]
    poly=Polygon(coords(way))
    center=poly.centroid
    if not poly.covers(center):center=poly.representative_point()
    emit('place-'+str(ident),center,'landmark',name,'OSM + university VR / research',confidence,
         osm_type='way',osm_id=ident,osm_url='https://www.openstreetmap.org/way/'+str(ident),subtype=role,point_role='polygon label point')
for ident,name,role in [
    (545660900,'第一教学楼','teaching'),(545660905,'图书馆','library'),
    (543815624,'大礼堂','auditorium'),(545622754,'八零广场','square'),
    (545622746,'基础教学楼','teaching'),(1098146560,'毛主席像','statue'),
    (543814740,'春晖楼','building'),(543814741,'开元楼','building'),
    (545622776,'第二教学楼','teaching'),(545660899,'第四教学楼','teaching')
]: landmark_way(ident,name,role)
gate_xy=coords(ways['543812798'])[0]
emit('place-main-gate',Point(gate_xy),'landmark','校南门','OSM + university VR scene 02','high',
     subtype='gate',point_role='campus perimeter/approach intersection',osm_type='way',osm_id=543812798,
     outward_bearing_deg=round((Geod(ellps='WGS84').inv(*gate_xy,*coords(ways['543812798'])[1])[0]+180)%360,2),
     osm_url='https://www.openstreetmap.org/way/543812798',
     form='中央浅石横梁与方柱，两侧较低的对称斜折翼；红色校名朝外。')
pools=unary_union([Polygon(coords(ways[str(i)])) for i in [545660916,545660917]])
emit('place-qinyuan',pools.centroid,'landmark','沁园','Research 2020 + OSM twin fountain polygons','approximate',
     subtype='garden',point_role='grounds label near twin pools; not clock position',
     source_osm_ways=[545660916,545660917])
# In university VR scene 16, the camera stands on the bridge between two basins.
# Facing the clock looks away from the east-side teaching tower visible on the
# reverse panorama. The bridge axis reaches the small OSM plaza ring to the west.
plaza_path=coords(ways['1564080227'])
loop=plaza_path[plaza_path.index(plaza_path[-1]):-1]
clock=Polygon(loop).centroid
bridge=coords(ways['1564080213'])[:2]
emit('place-qinyuan-clock',clock,'landmark','沁园世纪钟','Public VR scene 16 + OSM west plaza / bridge axis + Feng et al. fig.5','approximate',
     subtype='clock',point_role='western plaza centre along twin-basin footbridge axis; approximate monument position',
     horizontal_uncertainty_m=12,source_osm_ways=[1564080227,1564080228,1564080213],
     bridge_axis_wgs84=bridge,basin_osm_ids=[545660916,545660917],
     form='浅色双柱，中央竖向开缝，顶部四面方钟与冠饰；低阶基座、左右矮石座。')
out={'type':'FeatureCollection','name':'石家庄铁道大学校本部外部地物调查','features':items}
args.out.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
assert all(shape(f['geometry']).difference(edge.buffer(1e-10)).is_empty for f in items)
print(Counter(f['properties']['kind'] for f in items),'area_m2=',items[0]['properties']['area_m2'])
