from pathlib import Path
import math
import random
import json
import gzip
import sys
import re
import numpy as np
from collections import Counter
from shapely import constrained_delaunay_triangles, make_valid
from shapely.geometry import Point, Polygon, LineString, MultiPoint
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from assemble import BUILD, ROOT, parts, stable, read, write

PALETTE={
 '基座':'394e4e','地面':'b6c2a1','底盘边缘':'85977e','绿地':'94ad7d','树冠':'487a5c','树冠浅':'779e70','树干':'827760',
 '车道':'899591','人行道':'d7d1bc','路缘':'e5dfc9','广场':'d6c2a4','阴影基部':'9b9e91','墙面':'e7dfcd','墙面暖':'ddc7a9','墙面灰':'d6dad1',
 '老楼石材':'d9cbb2','窗带':'687f81','玻璃':'547d83','深窗':'526669','线脚':'f3eddb','砖色':'ac735a','平屋顶':'b4bcb4','暗顶':'83978f',
 '屋顶金属':'a6b6ad','泳池':'77ada9','水面':'79aeb0','水岸':'bac7b0','球场':'9dbbad','跑道':'bf8976','球线':'eee9d4',
 '钟体':'cbb389','钟盘':'fbf1cf','金属深':'455c59','钢轨':'596c70','列车蓝':'457787','金色':'d9b16d',
 '室内地面':'d8d0bd','室内地面二':'c8c8b7','内墙':'eadfc9','踢脚线':'939d8d','电梯标识':'419f8e','电梯板':'b8d8ca','门框':'b89063',
 '家具木':'a57d54','台面':'d3ad78','座椅':'597b71','床品':'92b6af','书脊':'447773','家具底':'5c6866','走廊灯':'f6dfab',
 '井字吊顶':'b9b8a7','米黄墙裙':'d9bd7d','深青门框':'356966','拼花地砖':'b6887d','书脊蓝':'536e88','书脊红':'ac6454','书脊黄':'c49e63',
 '绿板':'355f51','球场红':'bb6353','球场蓝':'5d86a1','球场绿':'61a08b','玻璃内':'aecbcd','铝合金':'b2bab4','纪念像铜':'9b7947','基座红石':'955f4d'
}
from vr_site_detail import SITE_PALETTE, decorate_site
PALETTE.update(SITE_PALETTE)
MATS=list(PALETTE)
def fnum(x):return round(float(x),3)
def shape_of(rings):return orient(Polygon(rings[0],rings[1:]),1)
class Mesh:
    def __init__(self,name,group,part='场地',uid='',level=-1):
        self.name,self.group,self.part,self.uid,self.level=name,group,part,uid,level
        self.v=[];self.idx={};self.faces=[];self.mat=[]
    def face(self,v,mat):
        ids=[]
        for p in v:
            k=tuple(fnum(s) for s in p);idx=self.idx.get(k)
            if idx is None:idx=len(self.v);self.v.append(k);self.idx[k]=idx
            ids.append(idx)
        if len(set(ids))>=3:self.faces.append(ids);self.mat.append(MATS.index(mat))
    def top(self,p,z,mat):
        for q in parts(p):
            if q.area<.002:continue
            for t in constrained_delaunay_triangles(q).geoms:
                self.face([(x,y,z) for x,y,*_ in list(orient(t,1).exterior.coords)[:3]],mat)
    def strip(self,a,b,z0,z1,mat):
        self.face([(a[0],a[1],z0),(b[0],b[1],z0),(b[0],b[1],z1),(a[0],a[1],z1)],mat)
    def sides(self,p,low,high,mat):
        for q in parts(p):
            q=orient(q,1)
            for r in [q.exterior,*q.interiors]:
                a=list(r.coords)
                for p0,p1 in zip(a,a[1:]):self.strip(p0,p1,low,high,mat)
    def slab(self,p,low,high,side,top=None):
        self.sides(p,low,high,side);self.top(p,high,top or side)
    def box(self,x,y,z,w,d,h,mat,ang=0):
        if min(w,d,h)<=.008:return
        c,s=math.cos(ang),math.sin(ang)
        q=[(x+i*c-j*s,y+i*s+j*c) for i,j in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]
        for a,b in zip(q,q[1:]+[q[0]]):self.strip(a,b,z,z+h,mat)
        self.face([(a,b,z+h) for a,b in q],mat);self.face([(a,b,z) for a,b in reversed(q)],mat)
    def beam(self,a,b,z,w,h,mat):
        dx,dy=b[0]-a[0],b[1]-a[1]
        self.box((a[0]+b[0])*.5,(a[1]+b[1])*.5,z,math.hypot(dx,dy),w,h,mat,math.atan2(dy,dx))
    def disk(self,x,y,z,r,h,mat,n=9,topr=None):
        rr=r if topr is None else topr
        a=[(x+r*math.cos(i*math.tau/n),y+r*math.sin(i*math.tau/n),z) for i in range(n)]
        b=[(x+rr*math.cos(i*math.tau/n),y+rr*math.sin(i*math.tau/n),z+h) for i in range(n)]
        for i in range(n):self.face([a[i],a[(i+1)%n],b[(i+1)%n],b[i]],mat)
        if rr:self.face(b,mat)
    def data(self):
        return {'name':self.name,'group':self.group,'part':self.part,'uid':self.uid,'floor':self.level,'v':self.v,'f':self.faces,'m':self.mat}

def flat(g,feat,z):
    if feat['gtype']=='Polygon':return shape_of(feat['coords'])
    if feat['gtype']=='LineString':return LineString(feat['coords'])
    return Point(feat['coords'])

def site_meshes(plan,polys):
    meshes={}; aux=[]
    def layer(n):
        if n not in meshes:meshes[n]=Mesh(n,n)
        return meshes[n]
    boundary=unary_union([flat(None,f,0) for f in plan['site'] if f['kind']=='boundary'])
    board=layer('校区底盘')
    board.slab(boundary.buffer(4,join_style=2),-5.5,-1.4,'基座','底盘边缘')
    board.slab(boundary,-1.4,0,'底盘边缘','地面')
    hard=unary_union(polys)
    rng=random.Random(102)
    water=[];grounds=[];green=[]
    for f in plan['site']:
        g=flat(None,f,0);kind=f['kind'];sub=str(f.get('subtype',''))+' '+str(f.get('sport',''))+' '+str(f.get('name',''))
        if kind=='boundary':continue
        if g.is_empty:continue
        if kind in ('road','path','rail','railway','track_line') and g.geom_type=='LineString':
            rail=kind in ('rail','railway','track_line') or f.get('railway')
            foot=any(t in sub.lower() for t in ['path','foot','pedestrian','steps','步行','步道']) or f.get('highway') in ['footway','path','steps','pedestrian']
            w=float(f.get('width_m') or (2.5 if foot else 4.4 if f.get('highway') in ('track','service') else 6))
            band=g.buffer(w*.5,cap_style=2,join_style=2)
            ground=layer('校园路网')
            if rail:
                for sign in [-1,1]:
                    for ln in parts(g.offset_curve(sign*.75),'LineString'):
                        ground.top(ln.buffer(.13,cap_style=2),.16,'钢轨')
                ground.top(g.buffer(1.65,cap_style=2),.095,'广场')
            else:
                ground.top(band.buffer(.38,join_style=2),.055 if not foot else .045,'路缘')
                ground.top(band,.064 if not foot else .052,'人行道' if foot else '车道')
            grounds.append(band);continue
        if kind=='landmark' and g.geom_type=='Point':aux.append((f,g));continue
        if g.geom_type!='Polygon':continue
        if kind in ('water','river'):
            m=layer('水域');m.top(g.buffer(.6),.050,'水岸');m.top(g,.063,'泳池' if 'swimming' in sub else '水面');water.append(g)
        elif kind in ('pitch','sport','sports','stadium','track'):
            if f.get('osm_id')==543812804:sub+=' 椭圆运动场示意分道'
            m=layer('运动场地');sport_mark(m,g,sub);grounds.append(g)
        elif kind in ('green','park','garden','lawn','wood'):
            m=layer('绿地与植被');m.top(g,.022,'绿地')
            if 'recreation_ground' not in sub:green.append(g)
        elif kind in ('plaza','road','path','parking','paved','railway'):
            m=layer('广场与铺地');m.top(g,.040,'广场' if kind not in ('road','path') else '人行道');grounds.append(g)
        elif kind=='structure':
            m=layer('小型附属构筑物');m.slab(g,.04,1.85,'墙面灰','暗顶')
    # Trees are cartographic symbols clipped to mapped green areas, without implying a tree inventory.
    blocked=unary_union([hard.buffer(1.6),*water,*grounds])
    plants=layer('示意树木')
    for patch in green:
        valid=patch.difference(blocked).buffer(-1.5)
        if valid.is_empty:continue
        x0,y0,x1,y1=valid.bounds
        step=10.8
        for i in range(max(1,math.ceil((x1-x0)/step))):
            for j in range(max(1,math.ceil((y1-y0)/step))):
                x=x0+(i+rng.uniform(.12,.87))*step;y=y0+(j+rng.uniform(.12,.87))*step
                if not valid.covers(Point(x,y)) or rng.random()<.25:continue
                sz=rng.uniform(.65,1.13);h=3.8*sz
                plants.disk(x,y,.06,.20*sz,h,'树干',6)
                plants.disk(x,y,h*.69,1.20*sz,2.2*sz,'树冠',8,2.75*sz)
                plants.disk(x,y,h*.69+2.2*sz,2.75*sz,3.0*sz,'树冠浅' if rng.random()<.33 else '树冠',8,.7*sz)
    # Roadside canopy is visible throughout the historic panorama. Rows here reproduce
    # the avenue type, not individual surveyed trees.
    no_tree=unary_union([hard.buffer(2.3),*water,*grounds])
    placed=set()
    for f in plan['site']:
        if f['kind']!='road' or f['gtype']!='LineString' or not f.get('name'):continue
        ln=LineString(f['coords'])
        if ln.length<26:continue
        for side in [-1,1]:
            for dist in range(9,int(ln.length-5),15):
                p=ln.interpolate(dist);r=ln.interpolate(min(ln.length,dist+1));dx=r.x-p.x;dy=r.y-p.y;l=math.hypot(dx,dy) or 1
                x=p.x-side*dy/l*6.0;y=p.y+side*dx/l*6.0
                ident=(round(x/4),round(y/4));cp=Point(x,y)
                if ident in placed or not boundary.contains(cp) or no_tree.covers(cp):continue
                placed.add(ident);sz=rng.uniform(.73,1.12)
                plants.disk(x,y,.07,.21*sz,3.5*sz,'树干',6)
                plants.disk(x,y,2.65*sz,1.1*sz,1.9*sz,'树冠',9,3.05*sz)
                plants.disk(x,y,4.55*sz,3.05*sz,1.9*sz,'树冠浅' if rng.random()<.36 else '树冠',9,2.4*sz)
                plants.disk(x,y,6.45*sz,2.4*sz,1.6*sz,'树冠',9,.65*sz)
    decorate_site(layer('地标轮廓示意'),plan)
    for f,g in aux:
        n=f['name'];x,y=g.x,g.y; m=layer('地标轮廓示意')
        if n=='毛主席像':
            for j in range(3):m.box(x,y,.05+j*.13,9.6-j*.62,8.7-j*.62,.13,'老楼石材')
            m.box(x,y,.44,2.9,2.6,.47,'基座红石');m.box(x,y,.91,2.46,2.18,2.45,'基座红石')
            m.box(x,y-1.105,1.66,1.49,.07,.60,'钟体')
            for s in [-1,1]:m.disk(x+s*.18,y,3.36,.22,1.31,'纪念像铜',7,.26)
            m.box(x,y,4.55,1.01,.63,1.31,'纪念像铜');m.disk(x,y-.025,5.84,.23,.38,'纪念像铜',8,.185)
            def limb(a,b,r):
                a=np.array(a);b=np.array(b);v=b-a;v=v/np.linalg.norm(v);u=np.cross(v,[0,1,0]);u=u/np.linalg.norm(u);w=np.cross(v,u)
                ends=[[q+r*scale*(u*math.cos(i*math.tau/8)+w*math.sin(i*math.tau/8)) for i in range(8)] for q,scale in [(a,1),(b,.73)]]
                for i in range(8):m.face([ends[0][i],ends[0][(i+1)%8],ends[1][(i+1)%8],ends[1][i]],'纪念像铜')
                m.face(ends[1],'纪念像铜')
            limb([x-.42,y,5.71],[x-.62,y-.06,4.7],.16);limb([x+.43,y,5.7],[x+.77,y-.13,6.19],.17);limb([x+.77,y-.13,6.19],[x+.83,y-.19,6.73],.12)
        if plan['key']=='main':continue
        if '门' in n and ('南门' in n or '东门' in n or '校门' in n):
            ang=0 if '南' in n else math.pi/2
            if '南' in n and plan['key']=='main':
                for dx in [-12,-8.4,8.4,12]:
                    m.box(x+dx,y,.06,1.38,2.6,5.5,'砖色',ang)
                m.box(x,y,5.48,27,3.15,2.0,'线脚',ang);m.box(x,y-1.595,5.62,25,.07,.13,'砖色')
            elif '东门' in n:
                for dx in [-11,11]:m.box(x,y+dx,.06,1.5,2.25,4.3,'墙面',ang)
        elif '世纪钟' in n:
            m.disk(x,y,.08,2.9,.62,'老楼石材',12);m.box(x,y,.7,2.05,2.05,7.4,'老楼石材')
            m.box(x,y,8.08,2.95,2.95,2.3,'钟体');m.disk(x,y,10.38,2.15,1.1,'屋顶金属',4,.08)
            for theta in (0,math.pi*.5,math.pi,math.pi*1.5):
                dx,dy=math.cos(theta),math.sin(theta)
                m.box(x+dx*1.49,y+dy*1.49,8.45,.09,1.6,1.6,'钟盘',theta)
                m.box(x+dx*1.55,y+dy*1.55,9.18,.10,.11,.58,'金属深',theta)
        elif '铁路文化园' in n:
            # The platform, blue locomotive and passenger coach are documented; their positions are illustrative.
            for dy in [-.74,.74]:m.box(x,y+dy,.12,44,.13,.12,'钢轨')
            for j in range(-21,22,2):m.box(x+j,y,.06,.24,2.4,.11,'家具木')
            for off,size,col in [(-8,14,'列车蓝'),(8,15.5,'树冠')]:
                m.box(x+off,y,.54,size,2.55,1.9,col);m.box(x+off,y,2.45,size+.1,2.65,.3,'暗顶')
                for sd in [-1,1]:
                    for i in range(int(size//2)):m.box(x+off-size*.42+i*1.88,y+sd*1.29,1.6,1.1,.07,.59,'窗带')
            m.box(x,y+4.2,.13,41,4.2,.5,'老楼石材')
            for i in [-16,-5,5,16]:m.box(x+i,y+4.3,.63,.26,.26,3.5,'金属深')
            m.box(x,y+4.3,4.07,40,5.1,.29,'屋顶金属')
    return [v for v in meshes.values() if v.v]

def sport_mark(m,g,sub):
    rect=g.minimum_rotated_rectangle; a=list(rect.exterior.coords)[:4]
    l=[math.dist(a[k],a[(k+1)%4]) for k in range(4)];k=l.index(max(l));c=g.centroid
    ang=math.atan2(a[(k+1)%4][1]-a[k][1],a[(k+1)%4][0]-a[k][0]);ln=max(l);width=min(l)
    def dot(x,y):return(c.x+x*math.cos(ang)-y*math.sin(ang),c.y+x*math.sin(ang)+y*math.cos(ang))
    def stripe(x1,y1,x2,y2):m.beam(dot(x1,y1),dot(x2,y2),.117,.20,.025,'球线')
    track='track' in sub or any(s in sub for s in ['田径','跑道','运动场','400米'])
    m.top(g,.09,'跑道' if track else '球场蓝' if 'basketball' in sub else '球场绿' if 'volleyball' in sub else '球场')
    if track and ln>70 and width>35:
        long=LineString([dot(-max(.1,(ln-width)/2),0),dot(max(.1,(ln-width)/2),0)])
        for r in [width*.45,width*.437,width*.423,width*.408]:
            p=long.buffer(r,quad_segs=30).intersection(g)
            m.top(p.boundary.buffer(.09),.109,'球线')
        m.top(long.buffer(width*.36).intersection(g),.11,'球场')
    if any(s in sub.lower() for s in ['soccer','football','足球']) or (track and width>45):
        x=ln*.34;y=width*.26
    elif any(s in sub.lower() for s in ['basket','篮球','tennis','网球','volleyball','排球']):
        x=min(ln*.44,14);y=min(width*.42,7.5)
    elif 'table_tennis' in sub:
        for u in (-ln*.25,0,ln*.25):
            for v in (-width*.22,width*.22):
                px,py=dot(u,v);m.box(px,py,.11,1.9,1.1,.62,'金属深',ang);m.box(px,py,.73,2.74,1.53,.06,'球场蓝',ang);m.box(px,py,.79,.035,1.56,.17,'球线',ang)
        return
    else:return
    if 'basket' in sub.lower():
        for side in [-1,1]:
            m.box(*dot(side*x*.84,0),.101,x*.30,y*.66,.013,'球场红',ang)
            px,py=dot(side*(x+.6),0);m.disk(px,py,.13,.10,3.25,'金属深')
            m.box(*dot(side*x,0),2.92,.09,1.65,1.04,'线脚',ang)
    for line in [(-x,-y,x,-y),(-x,y,x,y),(-x,-y,-x,y),(x,-y,x,y),(0,-y,0,y)]:stripe(*line)
    for i in range(24):
        r=min(y*.24,6);a=i*math.tau/24;b=(i+1)*math.tau/24;stripe(r*math.cos(a),r*math.sin(a),r*math.cos(b),r*math.sin(b))

def building_mesh(b,poly,base_z=0,has_entrance=True):
    name=b['name'];uid=b['uid'];h=b['height'];levels=b['levels'];dz=h/levels
    m=Mesh(f'{uid} {name} 外壳', '建筑外壳','外壳',uid);roof=Mesh(f'{uid} {name} 屋顶','屋顶','屋顶',uid)
    base={'住宿':'墙面暖','科研':'墙面灰','教学':'墙面','图书':'老楼石材','餐饮':'墙面暖','文体':'老楼石材','办公':'墙面','附属':'墙面灰','其他':'墙面'}[b['usage']]
    if name=='第一教学楼':base='老楼石材'
    door=Point(b['door']);chosen=False;found=0
    for ri,ring in enumerate([poly.exterior,*poly.interiors]):
        coords=list(ring.coords)
        for p,q in zip(coords,coords[1:]):
            ln=math.dist(p,q)
            if ln<.01:continue
            ux=(q[0]-p[0])/ln;uy=(q[1]-p[1])/ln
            def point(s,out=0):return (p[0]+ux*s+uy*out,p[1]+uy*s-ux*out)
            def band(x1,x2,z1,z2,mat,offset=.011):
                if x2-x1>.028 and z2-z1>.02:
                    m.strip(point(x1,offset),point(x2,offset),z1,z2,mat)
                    if mat in ('窗带','玻璃','深窗'):
                        m.strip(point(x2,-.037),point(x1,-.037),z1,z2,'玻璃内')
            edge=LineString([p,q]);is_door=has_entrance and not chosen and ri==0 and edge.distance(door)<.026
            if is_door:
                mid=edge.project(door);lo=max(0,mid-b['doorWidth']*.5);hi=min(ln,mid+b['doorWidth']*.5)
                clear=min(2.46,dz-.17)
                band(0,lo,.02,h,base,0);band(hi,ln,.02,h,base,0);band(lo,hi,clear,h,base,0)
                band(max(0,lo-.13),lo,.02,clear+.18,'门框',.04);band(hi,min(ln,hi+.13),.02,clear+.18,'门框',.04)
                band(lo,hi,clear,clear+.19,'门框',.045)
                along=math.atan2(uy,ux);d=b['door'];m.box(d[0]+uy*.5,d[1]-ux*.5,.11,b['doorWidth']+.65,1.18,.055,'老楼石材',along)
                chosen=True;found+=1
            else:band(0,ln,.02,h,base,0)
            spans0=[(0,ln)] if not is_door else [(0,lo),(hi,ln)]
            for a,c in spans0:band(a,c,.02,min(.64,h),'阴影基部',.022)
            if ln<3.35 or b['area_m2']<38:continue
            # Flatten repeated glazing and sill modules to a few faces per facade.
            bays=max(1,round(ln/(4.45 if b['usage']=='住宿' else 5.25)))
            for f in range(levels):
                z=f*dz; left=.55;right=ln-.55
                start=z+min(1.2,.32*dz);end=z+min(dz-.55,.76*dz)
                if name in ('春晖楼','基础教学楼') and ln>20:
                    for lo0,hi0 in (spans0 if is_door and f==0 else [(0,ln)]):
                        aa=max(left,lo0+.2);cc=min(right,hi0-.2);band(aa,cc,start,end,'玻璃',.028)
                    for j in range(1,bays):
                        xx=j*ln/bays
                        if not (is_door and f==0 and lo-.15<xx<hi+.15):band(xx-.16,xx+.16,start,end,'墙面',.04)
                else:
                    for j in range(bays):
                        pitch=ln/bays;w=min(2.85,pitch*.62)
                        a=(j+.5)*pitch-w*.5;c=a+w
                        if is_door and f==0 and a<hi+.10 and c>lo-.10:continue
                        band(a,c,start,end,'窗带' if b['usage']!='住宿' else '深窗',.027)
                        if w>2:band((a+c)/2-.055,(a+c)/2+.055,start,end,'墙面灰',.049)
                if ln>9 and dz>2.6:band(0,ln,z+dz-.24,z+dz-.08,'线脚',.029)
            if name=='基础教学楼' and ln>13:
                count=max(3,round(ln/2.85))
                for j in range(1,count):
                    along=ln*j/count
                    band(along-.20,along+.20,2.64 if is_door else .70,h,'线脚',.075)
                if base_z>0 and ln>44:
                    a,c=ln*.46,ln*.54
                    band(a,c,0,h-.65,'玻璃',.085)
                    for step in range(1,levels):band(a,c,step*dz-.12,step*dz+.08,'屋顶金属',.105)
    if has_entrance and found!=1:raise RuntimeError('Uncut entrance '+uid+' '+name)
    roof.slab(poly,h,h+.25,'线脚','平屋顶' if b['usage'] not in ('附属','科研') else '暗顶')
    if poly.area>160:
        rim=poly.difference(poly.buffer(-.30,join_style=2));roof.slab(rim,h+.25,h+.59,'屋顶金属','线脚')
    if base_z:
        for obj in (m,roof):
            obj.v=[(x,y,fnum(z+base_z)) for x,y,z in obj.v];obj.idx={}
    return m,roof

def floor_mesh(b,poly,layout,fl):
    h=b['height']/b['levels'];z=b.get('floorZ',{}).get(str(fl),fl*h)+.11
    h=b.get('floorZ',{}).get(str(fl+1),b['height'] if fl==b['levels']-1 else z-.11+h)-z+.11
    m=Mesh(f"{b['uid']} {b['name']} {fl+1:02}F", '室内分层','室内',b['uid'],fl)
    m.slab(poly,z-.12,z,'内墙','室内地面' if fl%2==0 else '室内地面二')
    # A lift landing connects every modelled storey. Its teal surface marks the same location in the viewer.
    lx,ly=b.get('floorLifts',{}).get(str(fl),layout['lift']);pad=Point(lx,ly).buffer(.68,quad_segs=8).intersection(poly)
    m.top(pad,z+.022,'电梯板')
    m.top(pad.boundary.buffer(.052).intersection(poly),z+.033,'电梯标识')
    if fl<0:m.sides(poly,z,z+h,'内墙')
    for w in layout.get('walls',[]):
        if w.get('floor',0)!=fl:continue
        m.beam(w['a'],w['b'],z,.13,max(1.8,h-.22),'内墙')
        if b['name']=='9栋':m.beam(w['a'],w['b'],z,.147,1.15,'米黄墙裙')
        m.beam(w['a'],w['b'],z,.158,.13,'踢脚线')
    eligible=[r for r in layout.get('rooms',[]) if r['floor']==fl]
    for j,r in enumerate(eligible):
        x,y=r['x'],r['y']
        m.box(x,y,z+h-.255,1.18,.24,.045,'井字吊顶')
        m.box(x,y,z+h-.282,1.06,.19,.035,'走廊灯')
    if b['name']=='9栋':
        for j,r in enumerate(eligible):
            tile=Point(r['x'],r['y']).buffer(.5,quad_segs=1).intersection(poly)
            m.top(tile,z+.018,'拼花地砖')
    for o in layout.get('furniture',[]):
        if o.get('floor',0)!=fl:continue
        x,y,w,d,angle,k=o['x'],o['y'],o['w'],o['d'],o.get('angle',0),str(o.get('kind','desk')).lower()
        c,s=math.cos(angle),math.sin(angle)
        def local(dx,dy,h0,sw,sd,sz,col):m.box(x+dx*c-dy*s,y+dx*s+dy*c,z+h0,sw,sd,sz,col,angle)
        if 'bed' in k or '床' in k:
            for xx in [-w*.46,w*.46]:
                for yy in [-d*.47,d*.47]:local(xx,yy,0,.045,.045,1.94,'铝合金')
            for ih in [.38,1.53]:
                local(0,0,ih,w,d,.075,'家具底');local(0,0,ih+.075,w*.93,d*.97,.09,'床品')
                local(0,-d*.34,ih+.165,w*.65,d*.17,.052,'内墙')
            local(-w*.48,.02,1.89,.045,d*.83,.045,'铝合金')
            for yy in [-d*.39,d*.39]:local(-w*.48,yy,1.6,.04,.04,.33,'铝合金')
            for hstep in [.30,.60,.90,1.2]:local(w*.455,d*.22,hstep,.08,.33,.032,'铝合金')
        elif k!='deskbook' and ('shelf' in k or 'book' in k or '柜' in k or '架' in k):
            for side in [-1,1]:local(side*(w/2-.035),0,.025,.07,d,1.72,'家具木')
            local(0,-d*.43,.05,w-.12,.05,1.64,'家具木')
            for slot in range(4):
                ih=.12+slot*.40;local(0,0,ih,w,d,.05,'台面')
                for jj,pc in enumerate(['书脊蓝','书脊红','书脊','书脊黄','书脊蓝','书脊']):
                    sw=(w-.20)/7.8
                    local(-(w-.22)/2+(jj+.55)*sw*1.12,.015,ih+.05,sw,d*.46,.24+.04*((jj+slot)%3),pc)
            local(0,0,1.74,w+.04,d+.04,.075,'家具木')
        elif 'seat' in k or 'chair' in k or '椅' in k or 'sofa' in k:
            m.box(x,y,z,w*.83,d*.83,.36,'家具底',angle);m.box(x,y,z+.36,w,d,.14,'座椅',angle)
        else:
            isdesk=k in ('desk','deskbook','table','labbench','bench')
            d2=d*(.63 if isdesk else .85);cy=-d*.15 if isdesk else 0
            for xx in [-w*.43,w*.43]:
                for yy in [-d2*.38,d2*.38]:local(xx,yy+cy,.01,.055,.055,.71,'家具底')
            local(0,cy,.71,w,d2,.075,'台面')
            if isdesk:
                chair=min(.46,w*.47);dy=d*.36
                for xx in [-chair*.36,chair*.36]:local(xx,dy,.01,.048,.15,.41,'家具底')
                local(0,dy,.42,chair,max(.21,d*.27),.072,'座椅');local(0,dy+d*.11,.48,chair,.043,.36,'座椅')
            if k=='desk' and w>1:local(-w*.22,cy,.79,w*.23,d2*.44,.026,'内墙')
            if k=='deskbook':
                for xx in [-w*.46,w*.46]:local(xx,-d*.30,.79,.045,d*.29,.77,'家具木')
                for hz in [.97,1.28,1.54]:local(0,-d*.31,hz,w*.96,d*.31,.04,'台面')
    return m

def generate(key):
    from interiors import interior_parts
    plan=read(BUILD/f'{key}-layout.json');bs=plan['buildings']
    meshes=site_meshes(plan,[shape_of(b['rings']) for b in bs])
    allitems=[m.data() for m in meshes]
    try:from facade_details import add_details
    except ImportError:add_details=None
    for b in bs:
        p=shape_of(b['rings']);total=b['levels'];upper=None;split=total;low=b['height'];tall=None
        if b['name']=='春晖楼':
            from chunhui import special_build
            allitems.extend(special_build(b,p));continue
        if b.get('massZones'):
            tall=max(b['massZones'],key=lambda s:s['h']);other=[s for s in b['massZones'] if s['levels']<total]
            if other:split=max(s['levels'] for s in other);low=max(s['h'] for s in other);upper=shape_of(tall['rings'])
        m,r=building_mesh({**b,'levels':split,'height':low},p)
        if add_details:add_details(m,r,{**b,'height':low,'levels':split},p)
        if b['name'].startswith('新公寓·'):
            from new_residence import add_residence_details
            add_residence_details(m,b,p)
        allitems.extend([m.data(),r.data()])
        if upper is not None:
            wm,wr=building_mesh({**b,'levels':total-split,'height':b['height']-low},upper,base_z=low+.01,has_entrance=False)
            wm.name+=' · 北塔';wr.name+=' · 北塔';allitems.extend([wm.data(),wr.data()])
        zones=[(0,split,p,low,b['door'])]
        if upper is not None:
            approach=upper.exterior.interpolate(upper.exterior.project(Point(b['inside'])))
            zones.append((split,total,upper,b['height']-low,(approach.x,approach.y)))
        basement=b.get('basements',0)
        if basement:zones.append((-basement,0,shape_of(b['basementRings']) if b.get('basementRings') else p,basement*3.35,b['door']))
        b.update({'walls':[],'furniture':[],'rooms':[],'floorRings':{},'floorLifts':{},'floorZ':{}})
        outlines={}
        for lo,hi,pr,span,d in zones:
            from room_fill import furnish,repair
            usage=b['usage'] if lo>=0 else '其他'
            chunk=interior_parts(pr,usage,hi-lo,span,d,b['seed']+lo)
            chunk=furnish(chunk,pr,usage,hi-lo,d,b['seed']+lo)
            if b['name']=='9栋':
                # Scene 68 shows freestanding wood desk/shelf units beside metal bunk beds.
                from shapely.affinity import rotate as rot,translate as move
                from shapely.geometry import box as rectangle
                for ff in range(hi-lo):
                    obs=[LineString([w['a'],w['b']]).buffer(.32) for w in chunk['walls'] if w['floor']==ff]
                    furnishing=[o for o in chunk['furniture'] if o['floor']==ff]
                    def footprint(o):
                        return move(rot(rectangle(-o['w']/2,-o['d']/2,o['w']/2,o['d']/2),o['angle'],use_radians=True),o['x'],o['y'])
                    obstacles=unary_union(obs+[footprint(o).buffer(.3) for o in furnishing]+[Point(chunk['lift']).buffer(1.1),Point(d).buffer(1.7)]+[Point(r['x'],r['y']).buffer(.67) for r in chunk['rooms'] if r['floor']==ff])
                    for bed in furnishing:
                        if bed.get('kind')!='bed':continue
                        angle=bed['angle'];c,s=math.cos(angle),math.sin(angle)
                        for dx,dy in [(1.6,0),(-1.6,0),(.4,1.9),(-.4,-1.9)]:
                            o={'x':fnum(bed['x']+dx*c-dy*s),'y':fnum(bed['y']+dx*s+dy*c),'w':1.18,'d':.9,'floor':ff,'angle':angle,'kind':'deskbook'}
                            g=footprint(o)
                            if pr.buffer(-.18).contains(g) and not obstacles.intersects(g):
                                chunk['furniture'].append(o);obstacles=unary_union([obstacles,g.buffer(.28)]);break
            chunk=repair(chunk,pr,hi-lo)
            if lo==0:b['lift']=chunk['lift'];b['circulation']=chunk['circulation']
            for k in ('walls','furniture','rooms'):
                for item in chunk.get(k,[]):
                    item['floor']+=lo
                    if k=='rooms' and lo:item['name']=re.sub(r'\s+\d+$','',item['name'])+' '+str(abs(item['floor']+1)*100+len(b['rooms'])%100+1)
                    b[k].append(item)
            for f in range(lo,hi):
                outlines[f]=pr;b['floorLifts'][str(f)]=chunk['lift']
                if lo>0:b['floorRings'][str(f)]=tall['rings']
                if lo<0 and b.get('basementRings'):b['floorRings'][str(f)]=b['basementRings']
                b['floorZ'][str(f)]=fnum((low if lo>0 else -span if lo<0 else 0)+(f-lo)*span/(hi-lo))
        for f in range(-basement,total):allitems.append(floor_mesh(b,outlines[f],b,f).data())
    with gzip.open(BUILD/f'{key}-meshes.json.gz','wt',encoding='utf-8',compresslevel=3) as fh:
        json.dump({'materials':PALETTE,'items':allitems},fh,ensure_ascii=False,separators=(',',':'))
    write(BUILD/f'{key}-tour.json',plan)
    print(key,'objects',len(allitems),'faces',sum(len(o['f']) for o in allitems),'rooms',sum(len(b['rooms']) for b in bs))
if __name__=='__main__':
    for k in sys.argv[1:] or ['main']:generate(k)
