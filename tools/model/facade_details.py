"""Small, image-informed outer details. All added signage panels are deliberately blank.

Scene evidence and limits on orientation are recorded in vr/facades.json. Local XY
uses East/North metres. Existing, navigable door openings always take precedence.
"""
import math
import re
from shapely.geometry import LineString,Point
from shapely.geometry.polygon import orient

PROFILES={
    '一教':'first','第一教学楼':'first','二教':'second','第二教学楼':'second',
    '四教':'fourth','第四教学楼':'fourth','图书馆':'library','基础教学楼':'tower',
    '基础教学大楼':'tower','春晖楼':'spring','开元楼':'kaiyuan',
    '学一食堂':'dining1','第一食堂':'dining1','学二食堂':'dining2','第二食堂':'dining2',
    '综合餐厅':'refectory','体育教学馆':'gym','游泳教学馆':'pool',
    '留学生宿舍':'intl','留学生宿舍（女）':'intl','男留学生公寓':'intl_round',
    '材料试验中心':'materials','机械工程学院':'mechanical','国家重点实验室':'laboratory',
    '信息科学与技术学院':'information','交通运输学院':'',
    '第四实验楼':'lab4','大礼堂':'',
}
def add_details(mesh,roof,b,poly):
    """Append details to an existing shell and detachable roof. No changes to base mesh."""
    name=b['name'].strip();profile=PROFILES.get(name)
    if profile is None:
        dorm=re.fullmatch(r'第?([0-9]+)栋(?:学生公寓)?',name)
        if not dorm or int(dorm[1]) not in (2,4,6,7,9,10,11):return
        profile='dorm_end' if int(dorm[1]) in (4,7) else 'dorm'
    if not profile:return
    poly=orient(poly,1);door=Point(b['door']);edge_list=[]
    for a,v in zip(poly.exterior.coords,list(poly.exterior.coords)[1:]):
        length=math.dist(a,v)
        if length<4:continue
        tx,ty=(v[0]-a[0])/length,(v[1]-a[1])/length;nx,ny=ty,-tx
        edge=LineString([a,v]);edge_list.append((a,length,tx,ty,nx,ny,edge))
    if not edge_list:return
    # For the two large documented south elevations, the dated aerial photograph and
    # north-up footprint agree. Ground-only panoramas are not compass observations.
    observed_front={'tower':(0,-1),'spring':(0,-1),'first':(0,-1),'refectory':(-1,0)}
    if profile in observed_front:
        fx,fy=observed_front[profile]
        edges=[q for q in edge_list if q[4]*fx+q[5]*fy>.70 and q[1]>=8]
        if not edges:return
        cx,cy=poly.centroid.coords[0]
        def score(edge):
            dx,dy=edge[6].centroid.x-cx,edge[6].centroid.y-cy
            return min(edge[1],45)*.21+(dx*fx+dy*fy)*.5-abs(-dx*fy+dy*fx)*1.3
        q=max(edges,key=score)
        along=q[1]/2
    else:
        q=min(edge_list,key=lambda t:t[6].distance(door)+max(0,11-t[1])*.8)
        along=q[6].project(door)
        if q[6].distance(door)>6:along=q[1]/2
    a,length,tx,ty,nx,ny,line=q
    # The portrait is attached to this actual edge, even on polygonal or L-shaped plans.
    if length<5:return
    reserve=min(5.4,length*.43);along=max(reserve,min(length-reserve,along))
    reach=min(along,length-along)-.25
    if reach<2.15:return
    ang=math.atan2(ty,tx);h=float(b['height']);level=max(1,int(b['levels']));floor=h/level
    def pt(u,v):
        return (a[0]+tx*(along+u)+nx*v,a[1]+ty*(along+u)+ny*v)
    def block(u,v,z,w,d,t,mat):
        if w<=0 or t<=0:return
        x,y=pt(u,v);mesh.box(x,y,z,w,d,t,mat,ang)
    def strip(u0,u1,z0,z1,mat,out=.11):
        if z1<=z0 or u1<=u0:return
        p1,p2=pt(u0,out),pt(u1,out);mesh.face([(*p1,z0),(*p2,z0),(*p2,z1),(*p1,z1)],mat)
    def clear_post(u,v,depth=1):
        # Leave a clear approach even when the placed visual portico and original
        # road-facing door point are not the same axis.
        return Point(pt(u,v)).distance(door)>(b.get('doorWidth',2.2)/2+depth*.5+.7)
    def portico(half,depth,top,mat='线脚',columns=2,round_columns=False):
        half=min(half,reach);top=min(top,h-.48)
        if top<2.65:return
        block(0,depth*.47,top,half*2,depth+.14,.32,mat)
        if columns:
            for i in range(columns):
                u=-(half-.45)+(half-.45)*2*i/(columns-1)
                if not clear_post(u,depth-.37):continue
                px,py=pt(u,depth-.37)
                if round_columns and hasattr(mesh,'disk'):mesh.disk(px,py,.1,.21,top-.1,'老楼石材',10)
                else:block(u,depth-.37,.1,.43,.46,top-.1,'老楼石材')
    if profile=='first':
        portico(5.5,1.65,3.3,'老楼石材',0)
        # Alternately projecting solid spandrel bays and narrow upright pilasters.
        count=max(2,min(10,round(length/5)));pitch=length/count
        for i in range(count):
            center=(i+.5)*pitch-along;half=pitch*.40
            for j in range(1,level):
                z=j*floor+.13
                v=[(*pt(center-half,.07),z),(*pt(center,.35),z),(*pt(center+half,.10),z)]
                for left,right in zip(v,v[1:]):mesh.face([left,right,(right[0],right[1],z+.38),(left[0],left[1],z+.38)],'老楼石材')
            if i>0:block(i*pitch-along,.14,2.90,.21,.25,max(0,h-3.05),'线脚')
    elif profile in ('second','mechanical','lab4','dining1','dining2','gym','pool','information','intl'):
        widths={'second':6.0,'mechanical':4.5,'lab4':3.6,'dining1':6.5,'dining2':7.0,'gym':6.1,'pool':3.8,'information':6,'intl':3.4}
        half=min(reach,widths[profile]);top={'gym':4.8,'dining1':3.6,'dining2':3.65}.get(profile,3.25)
        portico(half,2.1,top,'墙面暖' if profile in ('mechanical','dining1') else '线脚',4 if profile=='second' else 2,profile in ('second','gym'))
        if profile=='gym':
            strip(-along+.1,length-along-.1,h-.96,h-.12,'砖色',.2)
        elif profile=='dining1':
            for u in (-half+.45,half-.45):
                if clear_post(u,1.6):block(u,1.58,.2,.24,.56,3.2,'金色')
    elif profile=='library':
        half=min(reach,10.5);portico(half,1.85,3.35,'线脚',4)
        # The actual central stone sign divides openings. Paint just one safe adjacent
        # bay on this illustrative layout so the operational doorway stays open.
        u=half*.64
        if clear_post(u,.18,2.3):block(u,.16,.8,min(3,half*.60),.22,1.75,'砖色')
        for i in range(1,min(14,round(length/4.8))):
            u=-along+i*length/max(2,round(length/4.8));block(u,.16,3.6,.22,.28,max(0,h-3.68),'老楼石材')
    elif profile=='fourth':
        half=min(3.6,reach);top=min(h-1.35,3.15)
        if top<2.6:return
        block(0,.66,top,2*half,1.36,.24,'金色')
        block(0,1.23,top+.83,2*half,.16,.13,'金色');block(0,1.23,top+.39,2*half,.14,.12,'金色')
        for u in (-half+.15,0,half-.15):block(u,1.23,top+.22,.16,.18,.75,'金色')
    elif profile=='tower':
        half=min(reach,7.8);top=min(h*.25,15);portico(half,2.0,4.9,'线脚',4,True)
        strip(-half*.84,half*.84,5.36,top,'玻璃',.14)
        for u in (-half,half):block(u,.15,3.3,.38,.31,top-3.0,'线脚')
        accent=min(2.6,half*.46)
        strip(-accent,accent,top+.3,h-.85,'玻璃',.13)
        for z in range(2,level,3):
            if z*floor>top:block(0,.19,z*floor,accent*2+.4,.33,.35,'线脚')
    elif profile=='spring':
        half=min(reach,6.3);portal=min(h*.39,12.4)
        for u in (-half,half):
            if clear_post(u,.60):block(u,.60,.18,.69,1.13,portal,'老楼石材')
        block(0,.45,portal,2*half+1.0,1.0,.68,'线脚')
        strip(-half*.76,half*.76,portal+.68,min(h-.6,portal+floor*3.2),'玻璃',.15)
        for side in (-1,1):
            start=side*(half+2.2);end=side*min(reach-1.1,length*.44)
            if abs(end-start)<4:continue
            # Faceted, shallow bow windows seen together on both wings in scene 08.
            for k in range(level):
                z=k*floor+.3
                for seg in range(6):
                    t0,t1=seg/6,(seg+1)/6
                    def bow(t):return pt(start+(end-start)*t,.17+.61*math.sin(math.pi*t))
                    a0,b0=bow(t0),bow(t1)
                    if k==0 and LineString([a0,b0]).distance(door)<b.get('doorWidth',2)/2+1:continue
                    mesh.face([(*a0,z+.80),(*b0,z+.80),(*b0,z+floor*.65),(*a0,z+floor*.65)],'玻璃')
                    mesh.beam(a0,b0,z+floor*.65,.16,.42,'墙面暖')
        for side in (-1,1):
            block(side*(reach-.5),.18,.2,.59,.37,h-.2,'墙面暖')
    elif profile=='kaiyuan':
        half=min(reach,6.6);base=min(5.0,h-.8);portico(half,1.9,3.0,'墙面灰',2)
        if base>3.4:
            lower=pt(-half,.38);right=pt(half,.38);mid=pt(0,.38)
            mesh.face([(*lower,base-.12),(*right,base-.12),(*mid,base+min(2.3,half*.29))],'墙面灰')
            block(0,.38,base-.17,half*2,.24,.18,'金属深')
    elif profile=='refectory':
        half=min(reach,7.2);low=min(3.55,h*.43);high=min(h-.9,low+min(4.0,half*.65))
        if low<2.7:return
        strip(-half*.67,half*.67,low,high,'金属深',.16)
        for u in (-half*.71,half*.71):block(u,.18,low-.15,.26,.28,high-low+.33,'线脚')
        for z in (low-.16,high):block(0,.18,z,half*1.5,.29,.20,'线脚')
        portico(half,1.3,max(2.75,low-.5),'墙面暖',0)
        if h-high>2.25:
            middle=high+min((h-high)*.48,1.9);rad=min(half*.24,(h-high)*.32)
            for h0,v0,h1,v1 in [(0,1,1,0),(1,0,0,-1),(0,-1,-1,0),(-1,0,0,1)]:
                a0,b0=pt(rad*h0,.16),pt(rad*h1,.16)
                mesh.face([(*a0,middle+rad*v0),(*b0,middle+rad*v1),(*b0,middle+rad*v1-.10),(*a0,middle+rad*v0-.10)],'线脚')
    elif profile=='materials':
        half=min(reach,5);portico(half,1.7,3.45,'线脚',0)
        for side in (-1,1):
            if clear_post(side*(half-.5),1.25):
                a0=pt(side*(half-.22),1.30);b0=pt(side*(half-1.45),1.30)
                mesh.face([(a0[0]-.22*tx,a0[1]-.22*ty,.1),(a0[0]+.22*tx,a0[1]+.22*ty,.1),(b0[0]+.22*tx,b0[1]+.22*ty,3.45),(b0[0]-.22*tx,b0[1]-.22*ty,3.45)],'金色')
    elif profile=='laboratory':
        half=min(5,reach);strip(-half,half,3.22,min(h-.2,8.3),'玻璃',.12)
        portico(half*.7,1.65,3.08,'玻璃',0)
    elif profile=='intl_round':
        half=min(4.5,reach);portico(half,1.40,3.15,'墙面灰',2)
        # Shallow polygonal approximation of the entry's curved band.
        for q in range(5):
            t0=math.pi*q/5;t1=math.pi*(q+1)/5
            mesh.beam(pt(half*math.cos(t0),1+math.sin(t0)*1.12),pt(half*math.cos(t1),1+math.sin(t1)*1.12),3.45,.22,.35,'线脚')
    elif profile.startswith('dorm'):
        half=min(reach,2.6);portico(half,1.02,2.8,'墙面灰',0)
        if profile=='dorm_end':
            # At the observed gable, plain pale render dominates over small stair windows.
            if length<23:
                strip(-along+.35,length-along-.35,3.46,h-.28,'墙面暖',.10)
                for i in range(1,level):strip(-.46,.46,i*floor+1.0,min(h-.4,i*floor+2.0),'深窗',.135)
        else:
            step=max(3.5,length/8);count=max(1,int(length/step))
            for j in range(count):
                u=(j+.5)*length/count-along
                for k in range(1,level):
                    block(u+.48,.25,k*floor+.62,.68,.42,.43,'屋顶金属')
