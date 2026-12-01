"""Complete thin or irregular wings using perimeter rooms, retaining a connected access route."""
from shapely.geometry import Point,Polygon,LineString
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely.ops import nearest_points
import math
import random

KIND={'住宿':('寝室','bed',1.02,2.0),'教学':('教室','desk',1.6,1.25),'图书':('阅览室','shelf',2.35,.56),'办公':('办公室','desk',1.6,1.15),'科研':('工作室','labbench',1.75,.9),'餐饮':('就餐区','table',1.55,1.20),'文体':('活动室','bench',1.8,.62),'附属':('辅助间','counter',.95,.54),'其他':('多功能室','table',1.35,.92)}
def furnish(layout,poly,usage,floors,door,seed):
    poly=orient(poly,1); source=[w for w in layout['walls'] if w['floor']==0]
    mark=[Point(r['x'],r['y']) for r in layout['rooms'] if r['floor']==0]
    original=[LineString([w['a'],w['b']]).buffer(.20) for w in source]
    locked=unary_union(original+[p.buffer(.8) for p in mark]+[Point(door).buffer(2.4),Point(layout['lift']).buffer(1.5),Point(layout['spawn']).buffer(1.3)])
    core=poly.buffer(-.29,join_style=2)
    if core.is_empty:return layout
    def in_component(blocks,pts):
        free=core.difference(unary_union(blocks))
        parts=list(free.geoms) if hasattr(free,'geoms') else [free]
        access=min(parts,key=lambda g:g.distance(Point(layout['spawn'])),default=None)
        return access is not None and all(access.distance(p)<.04 for p in pts)
    rname,kind,w,d=KIND[usage];rooms=[];walls=[];furniture=[];reserved=[];samples=[Point(layout['lift'])]
    edges=list(zip(list(poly.exterior.coords),list(poly.exterior.coords)[1:]));edges.sort(key=lambda e:-math.dist(*e))
    desired=min(25,max(1,int(poly.area/(89 if usage=='住宿' else 155))))
    if poly.area<56:desired=0
    count=max(0,desired-len(source)//5);taken=0
    for a,b in edges:
        if taken>=count:break
        L=math.dist(a,b)
        if L<5.5:continue
        ux,uy=(b[0]-a[0])/L,(b[1]-a[1])/L;ang=math.atan2(uy,ux)
        def xy(u,v):return [round(a[0]+ux*u-uy*v,3),round(a[1]+uy*u+ux*v,3)]
        n=max(1,int(L/(5.9 if usage=='住宿' else 7.7)));span=L/n
        for j in range(n):
            if taken>=count:break
            mid=(j+.5)*span;half=min(span*.42,4.1 if usage=='住宿' else 5.4)
            if half<2.2:continue
            for depth in (5.3,4.3,3.65):
                polyroom=Polygon([xy(mid-half,.35),xy(mid+half,.35),xy(mid+half,depth),xy(mid-half,depth)])
                if not poly.contains(polyroom) or polyroom.buffer(.25).intersects(locked) or any(polyroom.buffer(.25).intersects(g) for g in reserved):continue
                # front is the corridor side. Door opening remains a genuine 1.65 m gap.
                segs=[(xy(mid-half,.35),xy(mid-half,depth)),(xy(mid+half,.35),xy(mid+half,depth)),
                      (xy(mid-half,depth),xy(mid-.83,depth)),(xy(mid+.83,depth),xy(mid+half,depth))]
                roompt=Point(xy(mid,depth-.9));roomf=[]
                for offset in ([-half*.48,half*.48] if half>2.8 else [0]):
                    px,py=xy(mid+offset,.70+d/2)
                    roomf.append({'x':px,'y':py,'w':w,'d':d,'angle':round(ang,6),'kind':kind})
                # Check new room and lift access against all the occupied room footprints.
                blockers=[r.buffer(.32) for r in reserved]+[LineString(seg).buffer(.35) for seg in segs]+original
                if not in_component(blockers,[roompt,Point(layout['lift'])]):continue
                walls+=segs;rooms.append((roompt.x,roompt.y));furniture+=roomf;reserved.append(polyroom);taken+=1;break
    if taken:
        for f in range(floors):
            for a,b in walls:layout['walls'].append({'a':a,'b':b,'floor':f})
            room0=sum(1 for r in layout['rooms'] if r['floor']==f)
            for j,(x,y) in enumerate(rooms):layout['rooms'].append({'x':x,'y':y,'floor':f,'name':f'{rname} {(f+1)*100+room0+j+1}'})
            for obj in furniture:layout['furniture'].append({**obj,'floor':f})
        layout['circulation']='周边房间与连续通行空间'
    if not layout['furniture'] and poly.area>18:
        # Small auxiliary buildings can use an open room with a single object against its wall.
        for a,b in edges:
            L=math.dist(a,b)
            if L<3:continue
            ux,uy=(b[0]-a[0])/L,(b[1]-a[1])/L
            for frac in [.28,.72,.5]:
                x=a[0]+(b[0]-a[0])*frac-uy*(.55+d/2);y=a[1]+(b[1]-a[1])*frac+ux*(.55+d/2)
                c=Point(x,y).buffer(math.hypot(w,d)*.5)
                if poly.contains(c) and not c.intersects(locked):
                    for f in range(floors):layout['furniture'].append({'floor':f,'x':round(x,3),'y':round(y,3),'w':w,'d':d,'angle':round(math.atan2(uy,ux),6),'kind':kind})
                    return layout
    return layout

def repair(layout,poly,levels):
    """Keep the virtual entry, lift and each room's standing point on walkable floor."""
    walk=poly.buffer(-.28,join_style=2)
    if walk.is_empty:return layout
    for f in range(levels):
        walls=[w for w in layout['walls'] if w['floor']==f]
        objects=[o for o in layout['furniture'] if o['floor']==f]
        room=[r for r in layout['rooms'] if r['floor']==f]
        if not room:continue
        polys=[]
        for w in walls:polys.append((w,LineString([w['a'],w['b']]).buffer(.355,cap_style=1)))
        for o in objects:
            c,s=math.cos(o['angle']),math.sin(o['angle']);x,y=o['x'],o['y'];w,d=o['w']/2,o['d']/2
            polyobj=Polygon([(x+i*c-j*s,y+i*s+j*c) for i,j in [(-w,-d),(w,-d),(w,d),(-w,d)]])
            polys.append((o,polyobj.buffer(.293,join_style=1)))
        lift=Point(layout['lift'])
        def connected(data):
            free=walk.difference(unary_union([g for _,g in data]));ps=list(free.geoms) if hasattr(free,'geoms') else [free]
            return min((g for g in ps if g.area>.002),key=lambda g:g.distance(lift),default=walk)
        core=connected(polys)
        for r in room:
            pt=Point(r['x'],r['y'])
            if core.covers(pt):continue
            # A standing marker can be beside a bed and also inside a disconnected
            # bedroom. Find a nearby place to stand before opening its access route.
            walk_any=walk.difference(unary_union([g for _,g in polys])).buffer(-.045)
            if not walk_any.is_empty and not walk_any.covers(pt) and walk_any.distance(pt)<.8:
                q=nearest_points(pt,walk_any)[1];r.update(x=round(q.x,3),y=round(q.y,3));pt=Point(r['x'],r['y'])
                if core.covers(pt):continue
            inner=core.buffer(-.035)
            if not inner.is_empty and inner.distance(pt)<.90:
                q=nearest_points(pt,inner)[1];r.update(x=round(q.x,3),y=round(q.y,3));continue
            # A completely isolated portion of a corridor needs a physical clearance change.
            # Try nearby furniture first, then open a wall panel between that room and the corridor.
            order=sorted(polys,key=lambda i:(0 if 'kind' in i[0] else 1,i[1].distance(pt)))
            fixed=False
            for item,g in order:
                less=[v for v in polys if v[0] is not item];candidate=connected(less)
                if candidate.distance(pt)>.08 or candidate.distance(Point(layout['spawn']))>.2:continue
                for records in (layout['furniture'],layout['walls']):
                    if item in records:records.remove(item);break
                polys=less;core=candidate;fixed=True;break
            if not fixed and not inner.is_empty and inner.distance(pt)<1.0:
                q=nearest_points(pt,inner)[1];r.update(x=round(q.x,3),y=round(q.y,3))
    return layout
