"""Chunhui Building: two occupied lower wings underneath a continuous upper bar.

The south view in the university virtual tour (08, 54) shows the large aperture
and column lines. Width, column spacing, interior assignments and the floor
at which the link starts are visual estimates. Local XY is East/North in metres.
"""
import math
from shapely import constrained_delaunay_triangles
from shapely.geometry import LineString,Point,Polygon
from shapely.geometry.polygon import orient


def _rings(p):
    p=orient(p,1)
    return [[[round(x,5),round(y,5)] for x,y in list(r.coords)[:-1]] for r in [p.exterior,*p.interiors]]


def prepare_chunhui(b,poly):
    """Partition a nearly-rectangular real footprint, then select two usable doors."""
    from assemble import entrance
    p=orient(poly,1)
    if p.geom_type!='Polygon' or p.area<150 or int(b['levels'])<4:
        raise ValueError('Chunhui needs an occupied multi-storey bar with a lower portal')
    edges=list(p.minimum_rotated_rectangle.exterior.coords)
    a,c=max(zip(edges,edges[1:]),key=lambda e:math.dist(*e))
    length=math.dist(a,c);ux,uy=(c[0]-a[0])/length,(c[1]-a[1])/length
    if ux<0:ux,uy=-ux,-uy
    vx,vy=-uy,ux
    center=p.centroid;cx,cy=center.x,center.y
    def xy(u,v):return (cx+ux*u+vx*v,cy+uy*u+vy*v)
    def uv(point):
        dx,dy=point[0]-cx,point[1]-cy
        return dx*ux+dy*uy,dx*vx+dy*vy
    outline=[uv(q) for q in p.exterior.coords]
    left,right=min(q[0] for q in outline),max(q[0] for q in outline)
    south,north=min(q[1] for q in outline),max(q[1] for q in outline)
    # Distinguish the open width between wing walls from the narrower carriageway
    # between free-standing columns. Scene 08 shows a side aisle beyond each column.
    half=(right-left)*.108
    middle_clear=min(11.0,half*1.12)
    def clip(x0,x1):
        box=Polygon([xy(x0,south-3),xy(x1,south-3),xy(x1,north+3),xy(x0,north+3)])
        q=p.intersection(box)
        if q.geom_type!='Polygon' or q.area<1:raise ValueError('Unexpected disjoint Chunhui wing')
        return orient(q,1)
    west,east,opening=clip(left-2,-half),clip(half,right+2),clip(-half,half)
    if abs(west.area+east.area+opening.area-p.area)>.015:raise ValueError('Incomplete partition')
    # Place the principal door on the same street side as the campus-level access
    # plan, but on an occupied wing. A secondary opening is on the east portal wall.
    primary_side=north+1 if uv(b['door'])[1]>=0 else south-1
    preferred=(Point(xy(-half-min(6.2,(abs(left)-half)*.25),primary_side)),Point(xy(half,0)))
    doors=[]
    for idx,(wing,hint) in enumerate(zip((west,east),preferred)):
        result=entrance(wing,None,hint)
        if not result:raise ValueError('No usable door for Chunhui wing')
        d,s,t,w=result
        doors.append({'wing':['西翼','东翼'][idx],'door':d,'inside':s,'tangent':t,'doorWidth':w})
    floors=int(b['levels']);lower=min(3,floors-1);rise=b['height']*lower/floors
    b.update({k:doors[0][k] for k in ('door','inside','tangent','doorWidth')})
    b['extraDoors']=[doors[1]]
    b['groundSolidParts']=[_rings(west),_rings(east)]
    b['entrance_basis']='主门在临街西翼、次门在东翼通廊侧，按通行模拟；门点未实测。'
    b['center']=[round(west.representative_point().x,3),round(west.representative_point().y,3)]
    b['throughPortal']={'width_m':round(half*2,2),'columnClearWidth_m':round(middle_clear,2),'sideAisleWidth_m':round(half-middle_clear/2-.88,2),'height_m':round(rise,2),'openFloors':lower,'pathEndpoints':[list(xy(0,south-3)),list(xy(0,north+3))],'rings':_rings(opening),'referenceScenes':[8,54],'basis':'全景比例估算：两翼墙面间总宽约20米，柱间中道约11米，外侧各留通道，取3层净空。不同参照边界的宽度不能混用，未获实测尺寸。'}
    return {'poly':p,'wings':[west,east],'opening':opening,'doors':doors,'xy':xy,'uv':uv,
            'bounds':(left,south,right,north),'half':half,'middle_clear':middle_clear,'lower':lower,'rise':rise,'angle':math.atan2(uy,ux)}


def add_chunhui_shell(b,poly,ctx=None):
    """Return actual Mesh objects plus the four physical column footprints."""
    from geometry import building_mesh,Mesh
    ctx=ctx or prepare_chunhui(b,poly)
    h=float(b['height']);n=int(b['levels']);dz=h/n
    lower=ctx['lower'];rise=ctx['rise'];xy=ctx['xy'];half=ctx['half'];ang=ctx['angle']
    left,south,right,north=ctx['bounds']
    meshes=[]
    for i,wing in enumerate(ctx['wings']):
        side={**b,**ctx['doors'][i],'height':rise,'levels':lower,'area_m2':wing.area}
        m,_=building_mesh(side,wing)
        m.name+=' · '+ctx['doors'][i]['wing']+'低区'
        meshes.append(m)  # No intermediate roof cap; each wing continues upward.
    up,roof=building_mesh({**b,'levels':n-lower,'height':h-rise},poly,base_z=rise,has_entrance=False)
    up.name+=' · 贯通门廊上部';roof.name+=' · 连体屋面'
    meshes.extend([up,roof])
    # A true down-facing soffit at the first occupied bridge storey.
    for tri in constrained_delaunay_triangles(ctx['opening']).geoms:
        corners=list(orient(tri,-1).exterior.coords)[:3]
        up.face([(x,y,rise-.025) for x,y in corners],'墙面')
    m=Mesh(b['uid']+' 春晖楼贯通架空层及立面','建筑外壳','外壳',b['uid'])
    meshes.append(m)
    # A flush paved surface is the only horizontal surface beneath the doorway.
    m.top(ctx['opening'],.045,'广场')
    column_rings=[]
    for s in (-1,1):
        for v in (south+1.15,north-1.15):
            u=s*(ctx['middle_clear']/2+.44);x,y=xy(u,v)
            m.box(x,y,.05,.74,.84,rise-.05,'老楼石材',ang)
            m.box(x,y,.055,.88,.98,.64,'阴影基部',ang)
            column_rings.append([list(xy(u+du,v+dv)) for du,dv in [(-.44,-.49),(.44,-.49),(.44,.49),(-.44,.49)]])
    def panel(u0,u1,front,z0,z1,mat):
        if z1>z0:m.face([(*xy(u0,front),z0),(*xy(u1,front),z0),(*xy(u1,front),z1),(*xy(u0,front),z1)],mat)
    # Portal is intentionally unobstructed below rise. The solid bridge and
    # unmistakable green window group start above the opening.
    for v in (south-.12,north+.12):
        ax,ay=xy(0,v);m.box(ax,ay,rise,half*2+.90,.35,.45,'线脚',ang)
    panel(-half*.80,half*.80,south-.15,rise+.50,min(h-.65,rise+dz*4.25),'玻璃')
    for j in range(1,5):
        z=rise+j*dz
        if z>=h-.6:break
        ax,ay=xy(0,south-.19);m.box(ax,ay,z,half*1.62,.15,.15,'屋顶金属',ang)
    for sign in (-1,1):
        start=sign*(half+2.6);end=sign*(min(abs(left),abs(right))-1.2)
        for fl in range(n):
            for seg in range(6):
                def bow(t):
                    # As in the south elevation, the top wing bands recede at
                    # successive floors. This affects facade trim, not the surveyed outline.
                    trim=max(0,fl-(n-5))*.85
                    return xy(start+(end-start)*t+sign*trim*(1-t),south-.24-.56*math.sin(t*math.pi))
                a0,a1=bow(seg/6),bow((seg+1)/6)
                if fl==0 and LineString([a0,a1]).distance(Point(b['door']))<b['doorWidth']*.5+.8:continue
                z=fl*dz;bottom,top=z+dz*.40,z+dz*.68
                m.face([(*a0,bottom),(*a1,bottom),(*a1,top),(*a0,top)],'玻璃')
                m.beam(a0,a1,top,.13,.34,'墙面暖')
        for u in (sign*(half+1.1),sign*(min(abs(left),abs(right))-.54)):
            ax,ay=xy(u,south-.1);m.box(ax,ay,2.85,.59,.22,h-2.9,'墙面')
        # The two stepped pale rooftop blocks are visible in scene 08.
        ax,ay=xy(sign*(half+4.5),0);roof.box(ax,ay,h+.25,3.9,min(5.2,(north-south)*.30),1.55,'墙面灰',ang)
    return meshes,column_rings


def special_build(b,poly):
    """Integration shortcut: serialize all shell/floor meshes and enrich b in place."""
    from geometry import floor_mesh
    from interiors import interior_parts
    ctx=prepare_chunhui(b,poly);meshes,column_rings=add_chunhui_shell(b,poly,ctx)
    n=int(b['levels']);dz=b['height']/n;lower=ctx['lower']
    b.update({'walls':[],'furniture':[],'rooms':[],'floorParts':{},'floorRings':{},'floorLifts':{},
              'floorLiftOptions':{},'floorZ':{str(i):round(dz*i,4) for i in range(n)},
              'circulation':'低区双翼分设入口及升降点，上部设连体公共过廊；室内为程序生成示意'})
    layouts=[]
    for i,wing in enumerate(ctx['wings']):
        door=ctx['doors'][i]
        layout=interior_parts(wing,b['usage'],n,b['height'],door['door'],b['seed']+317*i)
        for room in layout['rooms']:room['name']=door['wing']+' · '+room['name']
        for key in ('walls','furniture','rooms'):b[key].extend(layout[key])
        layouts.append(layout)
    lifts=[part['lift'] for part in layouts];b['lift']=lifts[0]
    for f in range(n):
        sf=str(f);b['floorLiftOptions'][sf]=lifts;b['floorLifts'][sf]=lifts[0]
        if f<lower:
            b['floorParts'][sf]=b['groundSolidParts']
            b['floorRings'][sf]=b['groundSolidParts'][0]  # fallback for a single-wing reader
            for i,wing in enumerate(ctx['wings']):
                side={**b,'floorLifts':{sf:lifts[i]}}
                m=floor_mesh(side,wing,layouts[i],f);m.name+=' · '+ctx['doors'][i]['wing']
                meshes.append(m)
        else:
            x,y=ctx['xy'](0,0);b['rooms'].append({'floor':f,'x':round(x,3),'y':round(y,3),'name':'东西翼公共过廊'})
            m=floor_mesh(b,poly,b,f);meshes.append(m)
            # floor_mesh already emits the west lift patch; repeat only the east patch.
            pad=Point(lifts[1]).buffer(.68,quad_segs=8).intersection(poly)
            z=b['floorZ'][sf]+.11
            m.top(pad,z+.022,'电梯板');m.top(pad.boundary.buffer(.052).intersection(poly),z+.033,'电梯标识')
    # Walk collision uses the pillar perimeters; full-height pillars were already
    # rendered as geometry above and must not be rebuilt as furniture on each floor.
    b['portalColumnFootprints']=column_rings
    for ring in column_rings:
        for a,c in zip(ring,ring[1:]+ring[:1]):b['walls'].append({'a':a,'b':c,'floor':0,'kind':'架空层柱边界'})
    return [m.data() for m in meshes]
