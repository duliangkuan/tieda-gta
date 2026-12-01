"""Original exterior details interpreted from the university's public VR.

Desktop/Blender share the same small indexed meshes. No photograph or font
file is embedded. Local XY is east/north in EPSG:32650; Z is metres.
"""
import math
from pyproj import Transformer
from shapely import constrained_delaunay_triangles
from shapely.geometry import LineString, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely.affinity import affine_transform

SITE_PALETTE = {'校名朱红':'a72f31','校门白石':'e7e4d9','校门红石':'a77f6f',
                '世纪钟粉石':'c9aca2','世纪钟踏石':'b49b89','雕塑浅石':'e7e7db'}


def _basis(axis):
    d=math.hypot(*axis)
    return axis[0]/d,axis[1]/d


def _rod(m,a,b,r,mat,n=7):
    """A small solid cylinder between arbitrary XYZ positions."""
    d=[b[i]-a[i] for i in range(3)];length=math.sqrt(sum(v*v for v in d))
    if length<.006:return
    dx,dy,dz=[v/length for v in d]
    if abs(dz)>.96:u=(1,0,0)
    else:
        h=math.hypot(dx,dy);u=(-dy/h,dx/h,0)
    dot=dx*u[0]+dy*u[1]+dz*u[2]
    ux,uy,uz=[v-dot*w for v,w in zip(u,(dx,dy,dz))]
    mag=math.sqrt(ux*ux+uy*uy+uz*uz);ux,uy,uz=ux/mag,uy/mag,uz/mag
    vx,vy,vz=dy*uz-dz*uy,dz*ux-dx*uz,dx*uy-dy*ux
    ends=[]
    for p in (a,b):
        ring=[]
        for i in range(n):
            ang=math.tau*i/n;c=r*math.cos(ang);s=r*math.sin(ang)
            ring.append((p[0]+ux*c+vx*s,p[1]+uy*c+vy*s,p[2]+uz*c+vz*s))
        ends.append(ring)
    low,high=ends
    for i in range(n):m.face([low[i],low[(i+1)%n],high[(i+1)%n],high[i]],mat)
    m.face(list(reversed(low)),mat);m.face(high,mat)


class _Frame:
    """Positive u is right to the observer, v points out towards them."""
    def __init__(self,mesh,center,outward):
        self.m=mesh;self.center=center;self.n=_basis(outward)
        self.t=(-self.n[1],self.n[0]);self.angle=math.atan2(self.t[1],self.t[0])
    def p(self,u,v,z):
        return (self.center[0]+u*self.t[0]+v*self.n[0],self.center[1]+u*self.t[1]+v*self.n[1],z)
    def box(self,u,v,z,w,d,h,material):
        x,y,_=self.p(u,v,z);self.m.box(x,y,z,w,d,h,material,self.angle)
    def rod(self,a,b,r,mat,n=7):
        _rod(self.m,self.p(*a),self.p(*b),r,mat,n)
    def face(self,uvz,mat):
        self.m.face([self.p(*p) for p in uvz],mat)


# Coordinate drawings of seven characters. Their strokes are authored here.
# Each glyph is a set of pen paths in a 10 x 10 square.
_GLYPHS={
 '石': [[(1,1.5),(8.9,1.3)],[(5.1,1.6),(4.0,3.9),(2.4,5.8),(1.0,7.0)],
        [(3.8,5.0),(3.7,8.9)],[(3.8,5.0),(8.4,4.8),(8.2,8.7),(3.7,8.7)]],
 '家': [[(4.7,.5),(5.4,1.4)],[(1.5,2.0),(1.1,3.6)],[(1.6,2.1),(8.6,1.9),(8.1,3.1)],
        [(2.8,3.8),(7.4,3.6)],[(4.9,3.9),(3.7,4.9),(2.1,5.5)],
        [(4.1,4.9),(5.2,5.6),(5.8,7.0),(5.8,8.5),(5.2,9.2),(4.0,8.8)],
        [(4.7,5.4),(3.7,6.3),(1.8,7.0)],[(5.4,6.8),(3.9,7.9),(1.4,8.8)],
        [(7.5,4.7),(6.5,5.7),(5.6,6.1)],[(6.1,6.0),(7.2,7.3),(9.1,8.4)]],
 '庄': [[(5.0,.6),(5.6,1.6)],[(2.1,2.1),(8.9,1.9)],[(2.2,2.1),(2.1,5.7),(1.6,7.6),(.9,9.0)],
        [(5.6,3.1),(5.5,8.6)],[(3.3,5.5),(8.0,5.3)],[(2.8,8.8),(9.0,8.5)]],
 '铁': [[(2.5,.7),(1.6,2.3),(.7,3.2)],[(1.7,2.5),(3.7,2.3)],
        [(1.3,4.1),(3.6,3.9)],[(.7,5.6),(3.7,5.4)],[(2.2,4.1),(2.1,8.7),(3.8,7.7)],
        [(5.7,1.2),(5.2,2.8),(4.5,3.8)],[(5.2,3.0),(8.8,2.7)],[(6.9,.6),(6.7,4.2),(6.4,5.9),(5.7,7.3),(4.0,9.)],
        [(4.2,5.2),(9.2,4.9)],[(6.8,5.2),(7.3,6.8),(8.2,8.0),(9.4,8.9)]],
 '道': [[(4.1,.8),(5.0,1.9)],[(7.7,.5),(6.8,2.0)],[(3.6,2.4),(8.9,2.2)],[(5.7,2.3),(5.1,3.4)],
        [(4.1,3.5),(4.1,7.3)],[(4.1,3.5),(8.3,3.3),(8.3,7.2),(4.1,7.3)],
        [(4.2,4.8),(8.0,4.6)],[(4.2,6.0),(8.0,5.9)],[(1.3,1.5),(2.4,2.5)],
        [(.8,4.2),(2.7,4.0),(2.4,6.7),(1.2,7.7)],[(.7,8.4),(2.2,7.7),(4.5,8.5),(6.6,8.8),(9.3,8.6)]],
 '大': [[(1.4,4.2),(8.8,3.9)],[(5.3,.7),(5.0,3.7),(4.5,5.7),(3.2,7.6),(1.0,9.0)],
        [(5.2,4.2),(6.0,5.9),(7.1,7.3),(9.2,8.9)]],
 '学': [[(2.4,.9),(3.2,2.3)],[(4.5,.6),(5.1,2.0)],[(7.8,.6),(6.7,2.5)],
        [(1.4,2.9),(1.0,4.5)],[(1.5,3.0),(8.8,2.8),(8.2,4.2)],
        [(3.0,4.6),(7.1,4.4),(5.2,5.9)],[(5.0,5.8),(5.2,6.6),(5.2,8.6),(4.6,9.2),(3.3,8.8)],
        [(1.1,6.8),(9.0,6.5)]],
 '兵': [[(7.7,.8),(5.,1.5),(2.7,1.7)],[(2.8,1.7),(2.6,6.4)],
        [(2.8,3.6),(8.3,3.3)],[(6.7,3.5),(6.7,6.2)],[(1.0,6.6),(9.2,6.3)],
        [(3.8,7.1),(2.7,8.1),(1.4,8.9)],[(6.5,7.1),(7.5,7.8),(8.8,8.9)]]
}


def _lettering(m,fr,label,spacing,scale,baseline,depth,depth_back,material):
    # Triangulate the original strokes into raised, individually selectable geometry.
    for n,char in enumerate(label):
        geom=unary_union([LineString(path).buffer(.32,quad_segs=2,cap_style='round',join_style='round') for path in _GLYPHS[char]])
        polys=[geom] if geom.geom_type=='Polygon' else list(geom.geoms)
        def glyph_point(x,y,v):
            return fr.p((n-(len(label)-1)/2)*spacing+(x-5)*scale,v,baseline+(5-y)*scale*1.1)
        for poly in polys:
            for tr in constrained_delaunay_triangles(poly).geoms:
                ring=list(orient(tr,-1).exterior.coords)[:3]
                m.face([glyph_point(x,y,depth)for x,y in ring],material)
            for ring in (poly.exterior,*poly.interiors):
                for a,b in zip(ring.coords,list(ring.coords)[1:]):
                    m.face([glyph_point(*a,depth_back),glyph_point(*b,depth_back),glyph_point(*b,depth),glyph_point(*a,depth)],material)


def _gate(m,feat,plan):
    # Use the donor approach line in projected coordinates for gate direction;
    # this also accounts for true/grid north convergence.
    way=next((f for f in plan['site'] if str(f.get('osm_id'))=='543812798' and f['gtype']=='LineString'),None)
    if way:
        sx,sy=feat['coords'];a,b=way['coords'][0],way['coords'][-1]
        inside=max([a,b],key=lambda p:math.hypot(p[0]-sx,p[1]-sy))
        n=(sx-inside[0],sy-inside[1])
    else:
        bearing=math.radians(feat.get('outward_bearing_deg',189.27));n=(math.sin(bearing),math.cos(bearing))
    fr=_Frame(m,feat['coords'],n)
    for side in (-1,1):
        # Splayed lower wings in pale masonry and continuous recessed dark glazing.
        fr.box(side*11.22,-.33,.15,6.1,3.76,.39,'阴影基部')
        fr.box(side*11.22,-.70,.54,6.04,3.26,2.85,'老楼石材')
        fr.box(side*11.20,1.01,.72,5.67,.075,2.17,'玻璃')
        for j in (-1,0,1):fr.box(side*11.2+j*1.75,1.085,.72,.093,.08,2.15,'校门白石')
        near,far=side*7.65,side*14.45
        for depth in (-2.31,2.18):
            fr.face([(near,depth,4.86),(far,depth,3.80),(far,depth,3.12),(near,depth,4.20)],'校门白石')
        fr.face([(near,-2.31,4.86),(far,-2.31,3.80),(far,2.18,3.80),(near,2.18,4.86)],'平屋顶')
        fr.box(side*14.15,1.55,.48,.47,.69,3.0,'校门白石')
        # Freestanding front/rear white piers; inset secondary rosy colonnade.
        for depth in (-1.8,1.74):
            fr.box(side*7.52,depth,.03,1.53,1.33,.23,'阴影基部')
            fr.box(side*7.52,depth,.26,1.42,1.25,6.82,'校门白石')
            fr.box(side*7.52,depth,7.02,1.63,1.42,.52,'校门白石')
            fr.box(side*3.71,depth-.42,.04,.91,.83,5.23,'校门红石')
        fr.box(side*7.52,0,6.75,1.63,4.95,.8,'校门白石')
    fr.box(0,-.13,5.01,15.1,5.13,.27,'老楼石材')
    fr.box(0,0,5.27,15.14,4.99,1.93,'校门白石')
    fr.box(0,-2.21,4.46,8.33,.47,.59,'校门红石')
    fr.box(0,.61,4.87,8.30,.48,.32,'校门红石')
    _lettering(m,fr,'石家庄铁道大学',1.89,.144,6.22,2.56,2.495,'校名朱红')


def _clock(m,f,plan):
    transformer=Transformer.from_crs(4326,32650,always_xy=True)
    ox,oy=plan['origin'];axis=f.get('bridge_axis_wgs84') or [[114.5011099,38.0820329],[114.5013945,38.0819958]]
    a,b=[(x-ox,y-oy)for x,y in (transformer.transform(*p)for p in axis)]
    toward=_basis((b[0]-a[0],b[1]-a[1]))
    fr=_Frame(m,f['coords'],toward)
    # Original reconstruction of the low western forecourt and three risers.
    for z,w,d in [(0.069,10.80,4.92),(.255,10.26,4.49),(.443,9.75,4.06)]:
        fr.box(0,0,z,w,d,.188,'世纪钟踏石')
    fr.box(0,-.08,.626,2.85,2.39,.24,'世纪钟粉石')
    for x in (-.69,.69):
        for y in (-.59,.59):
            fr.box(x,y,.863,.92,.81,7.73,'世纪钟粉石')
            fr.box(x,y,8.57,1.04,.93,.31,'世纪钟粉石')
    fr.box(0,0,8.88,2.37,2.08,.18,'阴影基部')
    fr.box(0,0,9.04,2.42,2.22,2.10,'世纪钟粉石')
    fr.box(0,0,11.13,2.48,2.28,.16,'世纪钟粉石')
    center=(f['coords'][0],f['coords'][1])
    for dx,dy,extent in [(fr.n[0],fr.n[1],1.12),(-fr.n[0],-fr.n[1],1.12),
                         (fr.t[0],fr.t[1],1.22),(-fr.t[0],-fr.t[1],1.22)]:
        dial=_Frame(m,center,(dx,dy));vz=10.11
        dial.box(0,extent+.014,vz-.87,1.73,.037,1.74,'钟盘')
        for i in range(12):
            ang=math.tau*i/12;s,c=math.sin(ang),math.cos(ang);long=i%3==0
            dial.rod((s*.67,extent+.052,vz+c*.67),(s*(.48 if long else .545),extent+.052,vz+c*(.48 if long else .545)),.043 if long else .028,'金属深',5)
        dial.rod((0,extent+.082,vz),(-.33,extent+.082,vz+.20),.052,'金属深')
        dial.rod((0,extent+.089,vz),(.40,extent+.089,vz+.32),.038,'金属深')
        dial.rod((0,extent+.065,vz),(0,extent+.118,vz),.09,'金属深',8)
    # Angular open crown, visible against the trees in the recent panorama.
    for sign in (-1,1):
        for depth in (-.86,.86):
            fr.rod((sign*1.07,depth,11.24),(sign*1.12,depth,11.87),.053,'金属深')
            fr.rod((sign*1.12,depth,11.87),(sign*.69,depth,11.64),.052,'金属深')
            fr.rod((sign*.69,depth,11.64),(0,depth,12.48),.052,'金属深')
    for sign in (-1,1):
        fr.box(sign*4.11,-.32,.63,1.24,1.12,.23,'世纪钟粉石')
        fr.box(sign*4.11,-.32,.86,.87,.82,.94,'世纪钟粉石')
        x,y,_=fr.p(sign*4.11,-.32,0);m.disk(x,y,1.80,.29,.23,'金色',10,topr=.18)
    pools=[Polygon(s['coords'][0]) for s in plan['site'] if s.get('osm_id') in (545660916,545660917) and s['gtype']=='Polygon']
    if len(pools)==2:
        for basin in pools:
            rim=basin.buffer(.34,join_style=2).difference(basin.buffer(-.12,join_style=2))
            m.slab(rim,.072,.27,'水岸','老楼石材')
            # Subtle nozzle loops are present in both shallow pools in scene 16.
            center=basin.centroid;rr=min(3.9,math.sqrt(basin.area)*.22)
            ring=center.buffer(rr,quad_segs=10).boundary.buffer(.027)
            m.top(ring,.082,'金属深')
            for k in range(12):
                k*=math.tau/12;m.disk(center.x+rr*math.cos(k),center.y+rr*math.sin(k),.083,.048,.09,'金属深',5)
        # Keep the mapped centreline over the basins; the reference bridge has
        # low coping instead of full-height railings.
        coords=[p for g in pools for p in g.exterior.coords]
        tt=[(p[0]-a[0])*toward[0]+(p[1]-a[1])*toward[1] for p in coords]
        t0,t1=min(tt)-.20,max(tt)+.20
        fr2=_Frame(m,(a[0]+(t0+t1)/2*toward[0],a[1]+(t0+t1)/2*toward[1]),toward)
        fr2.box(0,0,.077,2.19,t1-t0,.16,'老楼石材')
        for off in (-.94,.94):fr2.box(off,0,.237,.27,t1-t0,.19,'水岸')


def _square(m,f,plan):
    sq=next((s for s in plan['site'] if s.get('name')=='八零广场'and s['gtype']=='Polygon'),None)
    if not sq:return
    poly=Polygon(sq['coords'][0]);p=list(poly.minimum_rotated_rectangle.exterior.coords)
    a,b=max(zip(p,p[1:]),key=lambda ab:math.dist(*ab));dx,dy=_basis((b[0]-a[0],b[1]-a[1]))
    if dx<0:dx,dy=-dx,-dy
    along=math.dist(a,b);c=poly.centroid
    # Placement in the east part of the paved axis is approximate, not a surveyed point.
    fr=_Frame(m,(c.x+.25*along*dx,c.y+.25*along*dy),(-dx,-dy))
    # Scene 37's full-resolution face resolves a solid tilted cube and a round
    # bronze medallion, above the red inscribed plinth and its flanking panels.
    fr.box(0,0,.064,11.55,2.95,.23,'阴影基部')
    fr.box(0,-.26,.285,10.95,1.90,1.46,'金属深')
    fr.box(0,.26,.45,3.85,2.08,1.31,'校门红石')
    for sign in (-1,1):fr.box(sign*3.30,.80,.54,2.25,.33,1.10,'校门红石')
    _lettering(m,fr,'铁道兵',.96,.085,1.11,1.322,1.30,'金色')
    frontNormal=(0,.78,.626);vertical=(0,-frontNormal[2],frontNormal[1])
    c=(0,.44,3.30);half=1.63
    front=[(c[0]+half, c[1],c[2]),
           (0,c[1]+half*vertical[1],c[2]+half*vertical[2]),
           (-half,c[1],c[2]),
           (0,c[1]-half*vertical[1],c[2]-half*vertical[2])]
    back=[tuple(k-j*half*math.sqrt(2)for k,j in zip(p3,frontNormal))for p3 in front]
    fr.face(front,'雕塑浅石');fr.face(back[::-1],'老楼石材')
    for i in range(4):fr.face([front[i],front[(i+1)%4],back[(i+1)%4],back[i]],'世纪钟踏石' if i%2 else '老楼石材')
    def at(d):return tuple(a+b*d for a,b in zip(c,frontNormal))
    fr.rod(at(.012),at(.072),.75,'金色',24)
    fr.rod(at(.072),at(.098),.65,'金属深',24)
    pts=[]
    for i in range(10):
        angle=math.pi/2+i*math.pi/5;rr=.36 if i%2==0 else .17
        x,dy=math.cos(angle)*rr,math.sin(angle)*rr
        pts.append((x,c[1]+vertical[1]*dy+frontNormal[1]*.102,c[2]+vertical[2]*dy+frontNormal[2]*.102))
    for a,b in zip(pts,pts[1:]+pts[:1]):fr.rod(a,b,.030,'金色',5)


def decorate_site(mesh,plan):
    if plan.get('key')!='main':return {}
    landmarks={f.get('name'):f for f in plan['site'] if f.get('kind')=='landmark' and f.get('gtype')=='Point'}
    counts={}
    for name,fn in [('校南门',_gate),('沁园世纪钟',_clock),('八零广场',_square)]:
        if name in landmarks:
            before=len(mesh.faces);fn(mesh,landmarks[name],plan);counts[name]=len(mesh.faces)-before
    return counts


def spring_court_parts(building):
    """Recover approximate east/west podium wings for Chunhui's through-court.

    Returns local XY polygon rings (outer shell first), with the metre frame and
    suggested column axes. Its data are proportions interpreted from pano 08/54.
    """
    if building.get('name')!='春晖楼':return None
    rings=building['rings'];poly=Polygon(rings[0],rings[1:]);corners=list(poly.minimum_rotated_rectangle.exterior.coords)
    a,b=max(zip(corners,corners[1:]),key=lambda pair:math.dist(*pair))
    ex,ey=_basis((b[0]-a[0],b[1]-a[1]))
    if ex<0:ex,ey=-ex,-ey
    cx,cy=poly.centroid.coords[0]
    xy=affine_transform(poly,[ex,ey,-ey,ex,-cx*ex-cy*ey,cx*ey-cy*ex])
    l,s,r,n=xy.bounds;h=building['height'];lv=building['levels']
    gap=(r-l)*.218
    def pt(u,v):return [round(cx+ex*u-ey*v,3),round(cy+ey*u+ex*v,3)]
    def section(u0,u1):
        part=orient(xy.intersection(box(u0,s-.1,u1,n+.1)),1)
        return [[pt(u,v)for u,v in list(ring.coords)[:-1]] for ring in (part.exterior,*part.interiors)]
    cut=min(lv-1,max(1,round(lv*.255)))
    return {'longAxisUnit':[ex,ey],'width_m':round(r-l,2),'depth_m':round(n-s,2),'openingWidth_m':round(gap,2),
            'westRings':section(l-.1,-gap/2),'eastRings':section(gap/2,r+.1),'passageRings':section(-gap/2,gap/2),
            'cutFloor':cut,'clearHeight_m':round(h*cut/lv,2),'floorToCeiling_open':'南北贯通',
            'columnCentres':[pt(k*gap*.29,t*(n-s)*.33) for k in (-1,1) for t in (-1,1)],
            'centralGlazingWidth_m':round((r-l)*.126,2),'glazingTopHeight_m':round(.63*h,2),
            'evidence':'校方08航拍南立面、54号地面正面，OSM way 543814740；宽度和挑空高度为图像比例估算。'}
