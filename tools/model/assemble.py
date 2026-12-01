from pathlib import Path
from collections import Counter
import hashlib
import json
import math
import os
import re
import sys
import numpy as np
from pyproj import Transformer
from shapely import make_valid
from shapely.geometry import shape, mapping, Point, LineString, Polygon
from shapely.geometry.polygon import orient
from shapely.ops import transform, unary_union, nearest_points
from shapely.affinity import translate

REPOSITORY=Path(__file__).resolve().parents[2]
ROOT=REPOSITORY/'data'/'model-inputs'
BUILD=Path(os.environ.get('TIEDA_MODEL_BUILD', str(REPOSITORY/'build'/'model'))).resolve()
BUILD.mkdir(parents=True, exist_ok=True)
TO=Transformer.from_crs('EPSG:4326','EPSG:32650',always_xy=True).transform
FROM=Transformer.from_crs('EPSG:32650','EPSG:4326',always_xy=True).transform
TITLES={'main':'本部校区','longshan':'龙山校区'}
ALIASES={'一教':'第一教学楼','二教':'第二教学楼','三教':'第三教学楼','四教':'第四教学楼'}
def write(p,obj): p.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf-8')
def read(p):return json.loads(p.read_text('utf-8-sig'))
def parts(g,typ='Polygon'):
    if g.is_empty:return []
    if g.geom_type==typ:return [g]
    if hasattr(g,'geoms'):return [j for c in g.geoms for j in parts(c,typ)]
    return []
def num(a):
    if a is None:return None
    m=re.match(r'^\s*([\d.]+)',str(a))
    return float(m[1]) if m else None
def xyz(g):
    if g.geom_type=='Polygon':
        a=orient(g,1.);return [[[round(x,2),round(y,2)] for x,y,*_ in list(r.coords)[:-1]] for r in [a.exterior,*a.interiors]]
    if g.geom_type=='Point':return [round(g.x,2),round(g.y,2)]
    return [[round(x,2),round(y,2)] for x,y,*_ in g.coords]
def stable(t):return int.from_bytes(hashlib.sha256(t.encode()).digest()[:4],'little')
def dataset(file):
    fs=read(file)['features']
    return [(make_valid(transform(TO,shape(f['geometry']))),f.get('properties',{})) for f in fs if f.get('geometry')]
def infer(name,p,area):
    s=name+' '+str(p.get('subtype',''))+' '+str(p.get('usage',''))
    if re.search(r'宿舍|公寓|留学生|dorm|住宅|家属|^\d+栋',s):return '住宿'
    if re.search('食堂|餐厅|餐饮|美食|食府|餐饮',s):return '餐饮'
    if re.search('实验|实训|工程训练|研究|试验|laboratory',s):return '科研'
    if '图书' in s:return '图书'
    if re.search('教|学院|春晖|开元|公共课',s):return '教学'
    if re.search('体育|礼堂|游泳|场馆|看台|活动中心',s):return '文体'
    if re.search('办公|行政|后勤|服务中心',s):return '办公'
    return '附属' if area<170 else '其他'
def vertical(name,p,area,usage):
    tagged=num(p.get('levels') or p.get('building:levels') or p.get('floors'))
    given=num(p.get('height_m') or p.get('height'))
    predicted=num(p.get('height_estimate_m'))
    spacing={'住宿':3.15,'教学':3.85,'科研':3.9,'餐饮':4.0,'图书':4.0,'文体':5.0,'办公':3.6,'附属':3,'其他':3.45}[usage]
    typical={'住宿':6,'教学':4,'科研':3,'餐饮':2,'图书':4,'文体':2,'办公':4,'附属':1,'其他':(1 if area<320 else 2 if area<620 else 3)}[usage]
    # Named high-rises in the campus panorama have a distinct central mass. This is a form estimate.
    if name=='基础教学楼':typical=12
    if name=='春晖楼':typical=10
    if name=='大礼堂':typical=1;spacing=9
    if '门卫' in name:typical=1
    if tagged and 1<=tagged<=60: levels=int(round(tagged));basis='资料层数'
    elif given or predicted: levels=max(1,min(35,round(((given or predicted)-.55)/spacing)));basis='由高度推算层数'
    else: levels=typical;basis='用途与体量估层'
    if given and 2.2<=given<=210: h=given;hs='来源标注高度'
    elif predicted and 2.8<=predicted<=160 and not tagged: h=predicted;hs='遥感估高'
    else: h=levels*spacing+.6;hs='层数 × 典型层高估算'
    if name=='春晖楼' and not tagged and not given:
        levels=12;h=43.8;basis='全景08可辨水平楼层条带，目测约12层';hs='航拍目测层数 × 典型层高，非实测'
    return levels,round(max(h,levels*2.65+.22),2),basis,hs
def entrance(poly,roads,preferred,neighbors=None):
    ring=list(orient(poly,1).exterior.coords); candidates=[]
    for a,b in zip(ring,ring[1:]):
        edge=LineString([a,b]);length=edge.length
        if length<1.4:continue
        pt=edge.interpolate(.5,normalized=True);dr=pt.distance(roads) if roads is not None and not roads.is_empty else 0
        if preferred is not None:
            k=max(.62,min(length-.62,edge.project(preferred)));pt=edge.interpolate(k);score=pt.distance(preferred)
        else:score=dr*.75-min(length,28)*.12
        ux=(b[0]-a[0])/length;uy=(b[1]-a[1])/length
        if neighbors is not None and not neighbors.is_empty:
            approach=LineString([(pt.x+uy*.21,pt.y-ux*.21),(pt.x+uy*3.4,pt.y-ux*3.4)]).buffer(.29)
            if approach.intersects(neighbors):score+=10000+approach.intersection(neighbors).area*100
        for gap in (1.45,1,.62,.37):
            inside=Point(pt.x-uy*gap,pt.y+ux*gap)
            if poly.covers(inside.buffer(.12)):
                candidates.append((score,pt,inside,[ux,uy],min(2.4,length*.68)));break
    if not candidates:return None
    _,d,s,t,w=min(candidates,key=lambda i:i[0])
    return xyz(d),xyz(s),[round(v,6) for v in t],round(w,2)
def assemble(key):
    survey=dataset(ROOT/key/'survey.geojson')
    atlas=dataset(ROOT/'atlas'/f'{key}.geojson')
    bound=unary_union([g for g,p in survey if p.get('kind')=='boundary'])
    if bound.is_empty:raise ValueError('No campus boundary for '+key)
    ox,oy=[int(round(n/10)*10) for n in (bound.centroid.x,bound.centroid.y)]
    local=lambda g:translate(g,xoff=-ox,yoff=-oy)
    bound=local(bound)
    rows=[(local(g),p) for g,p in survey]
    extra=[(local(g),p) for g,p in atlas]
    bdata=[(a,p) for g,p in rows if p.get('kind')=='building' for a in parts(g)]
    rejected=[]
    if key=='main' or not bdata:
        occupied=[r for r,p in bdata]
        sport=unary_union([r for r,p in rows if p.get('kind') in ('pitch','water')])
        for g,p in sorted(extra,key=lambda i:-i[0].area):
            for a in parts(g):
                if a.area<5 or a.intersection(bound).area/a.area<.55:continue
                existing=max(((a.intersection(o).area/max(.01,min(a.area,o.area)),j) for j,o in enumerate(occupied) if a.intersects(o)),default=(0,-1))
                if existing[0]>.31:
                    if existing[1]<len(bdata) and p.get('height_estimate_m') and existing[0]>.72:
                        bdata[existing[1]][1].setdefault('height_estimate_m',p['height_estimate_m'])
                    rejected.append((p.get('id'),'重复或与优先轮廓重叠'));continue
                if not sport.is_empty and a.intersection(sport).area/a.area>.37:rejected.append((p.get('id'),'与水体或体育场冲突'));continue
                if existing[0]>.006:
                    a=a.difference(unary_union([o for o in occupied if a.intersects(o)]))
                    if a.is_empty:continue
                    a=max(parts(a),key=lambda x:x.area,default=Polygon())
                if a.area>=5:bdata.append((a,p));occupied.append(a)
    roadlines=[g for g,p in rows if p.get('kind') in ('road','path') and g.geom_type in ('LineString','MultiLineString')]
    roads=unary_union(roadlines) if roadlines else None
    entrances=[(g,p) for g,p in rows if p.get('kind')=='entrance' and g.geom_type=='Point']
    amenities=[]; features=[]; buildings=[]
    def exported(g,p):
        lonlat=transform(FROM,translate(g,xoff=ox,yoff=oy))
        features.append({'type':'Feature','geometry':mapping(lonlat),'properties':p})
    for g,p in rows:
        kind=p.get('kind','other')
        if kind=='building':continue
        gtype='Point' if g.geom_type in ('Point','MultiPoint') else 'LineString' if g.geom_type in ('LineString','MultiLineString') else 'Polygon'
        for a in parts(g,gtype):
            props={**p,'kind':kind,'name':p.get('name') or ''}
            amenities.append({'gtype':gtype,'coords':xyz(a),**props});exported(a,props)
    bdata.sort(key=lambda i:(round(i[0].centroid.y,1),round(i[0].centroid.x,1)))
    expanded=[];labels=[]
    for index,(g,tags) in enumerate(bdata,1):
        code=('B' if key=='main' else 'L')+f'{index:03}'
        if key=='main' and str(tags.get('osm_id'))=='1094655869':
            from new_residence import split_residence
            for j,spec in enumerate(split_residence(g)):
                meta={**tags,**{k:v for k,v in spec.items() if k!='poly'}}
                if spec.get('mass_id')=='tower-center':
                    meta['underground_levels']=2;meta['_basementRings']=xyz(g)
                expanded.append((spec['poly'],meta));labels.append(code+'ABCDE'[j])
        else:expanded.append((g,tags));labels.append(code)
    bdata=expanded
    profiles=read(ROOT/'vr/facades.json')['profiles'] if key=='main' and (ROOT/'vr/facades.json').exists() else []
    visual={str(pr['osm_way']):pr for pr in profiles if pr.get('osm_way')}
    for i,(raw,p) in enumerate(bdata):
        poly=orient(raw.simplify(.14,preserve_topology=True),1)
        if key=='main' and p.get('id')=='a7f6741a-ca81-4a7e-991f-c428384cdc52':
            p={**p,'name':'土木工程学院','name_basis':'全景03、24–27的连续立面、屋面与实名地点交叉匹配；位置中等偏高置信',
               'note':'用已知基础楼定向校核03中的楼端、退台与长天窗；地面24/27对照同一立面。登记为影像匹配，没有使用航拍机位充当楼心。'}
        name=p.get('name') or '';name=ALIASES.get(name,name)
        uid=labels[i]
        pref=None
        eligible=[g for g,pr in entrances if g.distance(poly.boundary)<1.5]
        if eligible:pref=eligible[0]
        direction_basis=''
        if p.get('entrance_wgs84'):
            pref=local(transform(TO,Point(p['entrance_wgs84'])));direction_basis=p.get('entrance_hint','来源给出的朝向；门位近似')
        if p.get('entrance_hint_xy'):
            pref=Point(p['entrance_hint_xy']);direction_basis='公寓组团示意入口，按朝运动场一侧的外部通行面选取'
        if name=='基础教学楼':
            # Central recess in south facade, identified in scene 06 and the ground-level entry view.
            pref=local(transform(TO,Point(114.5036133,38.08214385)));direction_basis='全景06、36：南侧中央玻璃门厅，门点按轮廓近似'
        if name=='第一教学楼':
            gate=next((g for g,pr in rows if pr.get('name')=='校南门' and g.geom_type=='Point'),None)
            if gate is not None:
                pref=gate;direction_basis='全景09、10：校门与一教前场对景；入口沿南侧中轴近似'
        nearby=unary_union([o for j,(o,_) in enumerate(bdata) if j!=i and o.distance(poly)<4])
        e=entrance(poly,roads,pref,nearby)
        if not e or poly.area<11 or poly.buffer(-.48).is_empty:
            props={**p,'kind':'structure','name':name or '小型构筑物','uid':uid,'note':'细小面，保留测绘轮廓'}
            amenities.append({'gtype':'Polygon','coords':xyz(poly),**props});exported(poly,props);continue
        usage=infer(name,p,poly.area); levels,h,lb,hb=vertical(name,p,poly.area,usage)
        if p.get('mass_id'):
            lb=p['levels_basis'];hb=p['height_basis'];usage='住宿'
        d,inside,tan,dwidth=e
        if not name: name=('附属建筑' if usage=='附属' else '未命名建筑')+' '+uid
        props={'kind':'building','uid':uid,'name':name,'usage':usage,'source':str(p.get('source','公开场地资料')),
               'confidence':str(p.get('confidence','资料轮廓')),'origin_id':str(p.get('osm_id') or p.get('id') or ''),
               'source_url':p.get('source_url') or p.get('osm_url') or '', 'area_m2':round(poly.area,1),'height':h,
               'levels':levels,'height_basis':hb,'levels_basis':lb,'entrance_basis':direction_basis or ('已映射入口附近' if pref is not None else '模拟入口，按道路和可用立面选取'),
               'interior_basis':'程序生成示意，非实测室内图','seed':stable(key+uid),'source_notes':str(p.get('note') or p.get('notes') or '')}
        for k in ['height_estimate_m','height_estimate_source','levels_source','name_basis','height_source','reference','designation','source_id']:
            if p.get(k) is not None: props[k]=p[k]
        pr=visual.get(props['origin_id'])
        if pr:
            props['vrScenes']=pr['scene_ids'];props['facade_basis']=pr['entrance']+' '+pr['orientation'];props['visually_identified']=bool(pr['scene_ids'])
        if name=='9栋':
            props['vrScenes']=[61,66,67,68,69];props['interior_basis']='门厅、墙裙、宿舍双层床和桌架参照全景66–69；具体房间与分层布局为生成示意'
        if name=='土木工程学院':props['vrScenes']=[3,24,25,27]
        exported(poly,props)
        b={**props,'rings':xyz(poly),'door':d,'inside':inside,'tangent':tan,'doorWidth':dwidth,'center':xyz(poly.representative_point()),'zbase':0}
        if p.get('underground_levels'):b['basements']=int(p['underground_levels'])
        if p.get('_basementRings'):b['basementRings']=p['_basementRings']
        if p.get('floor_uses'):b['floorUses']=p['floor_uses']
        if p.get('mass_zones'):
            b['massZones']=[]
            for zone in p['mass_zones']:
                rawzone=local(transform(TO,Polygon(zone['ring'])))
                g=max(parts(make_valid(rawzone).intersection(poly.buffer(.03))),key=lambda p:p.area,default=None)
                if g and g.area>6:b['massZones'].append({'name':zone['name'],'rings':xyz(g),'h':zone['height_m'],'levels':zone['levels'],'basis':zone['basis']})
        buildings.append(b)
    out={'key':key,'title':TITLES[key],'origin':[ox,oy],'crs':'EPSG:32650','bounds':[round(x,2) for x in bound.bounds],'boundsArea':round(bound.area),'buildings':buildings,'site':amenities,'excluded':rejected}
    write(BUILD/f'{key}-layout.json',out);write(BUILD/f'{key}-database.geojson',{'type':'FeatureCollection','name':TITLES[key],'features':features})
    print(key,'Buildings',len(buildings),'levels',sum(b['levels'] for b in buildings),'filtered',len(rejected),'site:',Counter(x['kind'] for x in amenities))
if __name__=='__main__':
    for campus in sys.argv[1:] or ['main']:assemble(campus)
