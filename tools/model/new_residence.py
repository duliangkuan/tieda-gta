"""West campus residence massing, within the existing surveyed OSM complex envelope.

The contractor's 2022 completion photographs show three sampled tower end walls
fronting the sports ground plus two setback glazed sections. Their five model
regions below are descriptive masses; no official building numbers or as-built
partition coordinates are asserted.
"""
import math
from shapely.geometry import Point,Polygon
from shapely.geometry.polygon import orient

PRESS='https://www.sina.cn/news/detail/4816886174587780.html'
ENVELOPE='https://www.openstreetmap.org/way/1094655869'
def _frame(poly):
    xy=list(poly.minimum_rotated_rectangle.exterior.coords)
    a,b=max(zip(xy,xy[1:]),key=lambda seg:math.dist(*seg))
    length=math.dist(a,b);nx=(b[0]-a[0])/length;ny=(b[1]-a[1])/length
    if ny<0:nx,ny=-nx,-ny
    ex,ey=ny,-nx
    cx,cy=poly.centroid.coords[0]
    def point(e,n):return cx+ex*e+nx*n,cy+ey*e+ny*n
    nc=[(x-cx)*nx+(y-cy)*ny for x,y in poly.exterior.coords]
    ec=[(x-cx)*ex+(y-cy)*ey for x,y in poly.exterior.coords]
    return point,(min(ec),max(ec),min(nc),max(nc)),(ex,ey,nx,ny)


def split_residence(poly):
    """Return five non-overlapping, individually enterable model masses in local XY metres.

    Each result includes a Shapely poly, name, levels, height_m, levels_basis,
    height_basis, source/URLs and an exterior entrance_hint_xy. Widths/depths
    are estimated from the published three-tower silhouette within OSM's single
    measured boundary; a center tower is the only recipient of its 23-level tag.
    """
    if poly.geom_type!='Polygon' or not poly.is_valid or poly.area<=0:
        raise ValueError('Expected a valid residence-complex footprint')
    point,(e0,e1,n0,n1),_= _frame(poly)
    def xy(e,n):return point(e0+(e1-e0)*e,n0+(n1-n0)*n)
    # West = track side. Three near-white gables address the track; the broad glazed
    # masses sit at the eastern back of the resulting two courts.
    specs=[
        ('新公寓·北翼','tower-north',.035,.965,.800,.955,17),
        ('新公寓·北段玻璃连接体','glazed-north',.675,.965,.5775,.800,13),
        ('新公寓·中央高翼','tower-center',.035,.965,.4225,.5775,23),
        ('新公寓·南段玻璃连接体','glazed-south',.675,.965,.200,.4225,13),
        ('新公寓·南翼','tower-south',.035,.965,.045,.200,17),
    ]
    out=[]
    for label,mass,west,east,south,north,levels in specs:
        g=poly.intersection(Polygon([xy(west,south),xy(east,south),xy(east,north),xy(west,north)]))
        if g.geom_type!='Polygon' or g.area<=0:raise ValueError('Unexpected residence envelope')
        p=orient(g,1)
        hint=p.exterior.interpolate(p.exterior.project(Point(xy(west,(south+north)/2))))
        floor_evidence=('OSM整组原标签23层，仅用于照片中最高中央翼，归属为近似。' if mass=='tower-center'
                       else '以正立面可见高度与中央23层参照的约0.74比例估计，未获得分栋实测层数。' if mass.startswith('tower-')
                       else '由正立面低玻璃段与中央23层参照的约0.57高度比例估计，未取得分栋实测层数。')
        out.append({'poly':p,'name':label,'levels':levels,'height_m':round(levels*3.10+.65,2),
            'levels_basis':floor_evidence,'levels_source':floor_evidence,
            'height_basis':'按层数×3.10米+0.65米檐口估算，无竣工实测米高。','height_source':'照片相对高度与估算层高',
            'usage':'住宿','mass_id':mass,'mass_role':'tower' if mass.startswith('tower') else 'glazed-connector',
            'entrance_hint_xy':[hint.x,hint.y],'entrance_xy':[hint.x,hint.y],
            'reference':PRESS,'source_url':PRESS,'source':'© OpenStreetMap contributors；中国铁建2022年竣工图用于外观核对；原创近似分块',
            'confidence':'photo-informed-approximate','name_basis':'模型体块描述，非官方楼号',
            'note':'整体地块边界来自OSM 1094655869。三排公寓端墙朝西侧运动场、东部两段低玻璃体量连接侧翼；体块平面由原始地块分割，非描摹实测楼脚。报道所述地下配套两层属于整个项目，不分摊为五套实测地下室。'})
    return out


def add_residence_details(mesh,b,poly):
    """Optional lightweight photo-informed gable and glass panels, clear above access doors."""
    name=b.get('name','')
    if not name.startswith('新公寓·'):return
    h=b['height'];lv=b['levels'];dz=h/lv
    # The projected east-west axis is long for a tower but short for a connector.
    r=list(orient(poly,1).exterior.coords);edges=[]
    for a,c in zip(r,r[1:]):
        length=math.dist(a,c)
        if length<2:continue
        ux,uy=(c[0]-a[0])/length,(c[1]-a[1])/length;nx,ny=uy,-ux
        if nx<-.65:edges.append((length,a,ux,uy,nx,ny))
    if not edges:return
    length,a,ux,uy,nx,ny=max(edges,key=lambda q:q[0]);ang=math.atan2(uy,ux)
    def point(u,d):return a[0]+ux*u+nx*d,a[1]+uy*u+ny*d
    def panel(middle,w,z,t,mat,depth=.085):
        if w<.08 or t<=0:return
        x,y=point(middle,depth);mesh.box(x,y,z,w,.055,t,mat,ang)
    if '玻璃连接体' in name:
        # High glazed frontal surface behind the three towers; the ground tier
        # keeps the building's real navigable opening and original room layout.
        panel(length/2,length*.89,3.03,h-3.71,'玻璃')
        for i in range(1,7):panel(length*(.055+.89*i/7),.18,3.04,h-3.75,'屋顶金属',.145)
        for k in range(1,lv):panel(length/2,length*.91,k*dz,.13,'屋顶金属',.16)
        panel(length/2,length*.93,h-.62,.44,'线脚',.17)
    else:
        # Smooth pale end wall cut by one slender vertical slot, then a small
        # dark rectangular accent at its highest point. No guessed text or emblems.
        panel(length/2,length-.18,2.95,h-3.07,'墙面灰')
        panel(length/2,max(1.1,length*.16),3.04,h-4.42,'玻璃',.155)
        for k in range(1,lv):panel(length/2,max(1.1,length*.16),k*dz,.13,'屋顶金属',.185)
        panel(length/2,max(1.45,length*.22),h-2.2,2.03,'金属深',.21)
