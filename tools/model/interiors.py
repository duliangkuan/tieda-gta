"""Generate playable, explicitly illustrative interiors inside real building footprints.

Public entry point: interior_parts(poly, usage, levels, height, door, seed, overrides=None).
Coordinates are in the supplied metre-based XY frame. Floors are zero-based. A furniture
angle is counterclockwise radians from +X. No partitions cross courtyards or building edges.
"""
import hashlib
import math
import random

from shapely.affinity import affine_transform
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points, unary_union


# Preferred bay width, depth, doorway width, name and furniture type.
PROGRAMS = {
    '教学': (8.2, 9.2, 1.95, '教室', 'desk'),
    '住宿': (5.6, 6.8, 1.55, '寝室', 'bed'),
    '科研': (8.0, 8.4, 1.90, '实验室', 'labbench'),
    '办公': (6.5, 7.2, 1.65, '办公室', 'desk'),
    '图书': (9.5, 10.0, 2.25, '阅览室', 'shelf'),
    '餐饮': (11.0, 9.5, 2.40, '用餐区', 'table'),
    '文体': (12.0, 10.5, 2.60, '活动室', 'bench'),
    '附属': (6.0, 5.8, 1.75, '辅助用房', 'counter'),
    '其他': (7.5, 7.8, 1.90, '活动室', 'table'),
}
OBJECT_SIZE = {
    'bed': (1.03, 2.0), 'desk': (1.35, .66), 'labbench': (2.05, .90),
    'table': (1.4, .82), 'shelf': (2.2, .47), 'bench': (1.90, .55), 'counter': (1.6, .65),
}


def _polygons(geometry):
    if geometry.is_empty:
        return []
    if geometry.geom_type == 'Polygon':
        return [geometry]
    return [p for child in getattr(geometry, 'geoms', ()) for p in _polygons(child)]


def _lines(geometry):
    if geometry.is_empty:
        return []
    if geometry.geom_type == 'LineString':
        return [geometry] if geometry.length > .1 else []
    return [p for child in getattr(geometry, 'geoms', ()) for p in _lines(child)]


def _component(geometry, point):
    parts = _polygons(geometry)
    return min(parts, key=lambda g: (g.distance(point), -g.area)) if parts else None


def _axis_frame(poly):
    bounds = list(poly.minimum_rotated_rectangle.exterior.coords)
    segments = [(b[0]-a[0], b[1]-a[1]) for a,b in zip(bounds,bounds[1:])]
    dx,dy = max(segments,key=lambda s:math.hypot(*s))
    length = math.hypot(dx,dy)
    ux,uy = dx/length,dy/length
    if ux<-.000001 or (abs(ux)<.000001 and uy<0):
        ux,uy=-ux,-uy
    ox,oy=poly.centroid.coords[0]
    transform=[ux,uy,-uy,ux,-ox*ux-oy*uy,ox*uy-oy*ux]
    def world(x,y):
        return [round(ox+ux*x-uy*y,3),round(oy+uy*x+ux*y,3)]
    return transform,world,math.atan2(uy,ux)


def _central_spine(core,entry):
    # Shrink first so that the entire future hallway has enough headroom on both sides.
    inset=core.buffer(-1.46,join_style=2)
    if inset.is_empty:
        return None
    x0,y0,x1,y1=inset.bounds
    ys=[inset.representative_point().y]+[y0+(y1-y0)*f for f in (.32,.42,.5,.58,.68)]
    best=None
    for y in ys:
        line=LineString([(x0-1,y),(x1+1,y)])
        for seg in _lines(inset.intersection(line)):
            score=seg.length-.30*entry.distance(seg)
            if best is None or score>best[0]:
                best=(score,seg)
    return best[1] if best is not None else None


def interior_parts(poly, usage, levels, height, door, seed, overrides=None):
    """Lay out room clusters around a clear corridor, or leave narrow/irregular halls open.

    Optional overrides: max_rooms_per_floor (0 yields an open plan), room_name (string).
    The elevator location is shared across all returned floors. floor and room indices
    are stable for identical inputs. height is accepted for callers that build the slabs.
    """
    if not isinstance(poly,Polygon) or poly.is_empty or poly.area<=0:
        raise ValueError('A nonempty Polygon in local metres is required')
    if not poly.is_valid:
        p=_component(poly.buffer(0),Point(door))
        if p is None: raise ValueError('Cannot repair supplied footprint')
        poly=p
    floors=max(1,int(levels));overrides=overrides or {}
    program=PROGRAMS.get(usage,PROGRAMS['其他'])
    target_width,target_depth,opening,room_name,object_kind=program
    room_name=overrides.get('room_name',room_name)
    rng=random.Random(int.from_bytes(hashlib.sha256(str(seed).encode()).digest()[:8],'big'))
    transform,world,angle=_axis_frame(poly)
    local=affine_transform(poly,transform)
    entry=affine_transform(Point(door),transform)
    core=None
    for clearance in (.91,.68,.43,.20):
        core=_component(local.buffer(-clearance,join_style=2),entry)
        if core is not None:break
    if core is None:core=local
    spawn=nearest_points(entry,core)[1]
    toward=core.representative_point()
    if core.covers(LineString([spawn,toward])) and spawn.distance(toward)>.65:
        spawn=LineString([spawn,toward]).interpolate(.39)
    if not local.contains(spawn):spawn=toward

    spine=_central_spine(core,spawn)
    lift=toward
    if spine is not None and spine.length>4:
        lift=spine.interpolate(.53,normalized=True)
    result={'walls':[],'furniture':[],'spawn':world(spawn.x,spawn.y),'lift':world(lift.x,lift.y),
            'rooms':[],'circulation':'开放通行','basis':'程序生成示意，非实测室内图'}
    pods=[]
    allocation=min(14,max(0,int(overrides.get('max_rooms_per_floor',10))))
    compactness=local.area/local.minimum_rotated_rectangle.area
    if spine is not None and spine.length>=8 and local.area>=92 and allocation>0 and compactness>.40:
        left,cy,right,_=spine.bounds
        hallway=1.58 if usage in ('文体','图书','餐饮','教学') else 1.36
        bays=max(1,min(math.ceil(allocation/2),int((right-left)/target_width+.25)))
        # End caps let a player get around the cluster where exterior space permits.
        usable=right-left-.9;bay_width=min(target_width*1.24,usable/bays)
        start=(left+right-bays*bay_width)/2
        entry_clear=spawn.buffer(1.65)
        allowed=core.buffer(.001)
        for side in (-1,1):
            front=cy+side*hallway
            for j in range(bays):
                if len(pods)>=allocation:break
                x0=start+j*bay_width+.10;x1=start+(j+1)*bay_width-.10
                if x1-x0<3.7:continue
                # Reduce depth at irregular exterior walls. Every retained corner and
                # the whole rectangle must lie in the original habitable component.
                depths=[target_depth*(1-.1*k) for k in range(7)]
                for depth in depths:
                    if depth<3.6:break
                    back=front+side*depth;room=box(x0,min(front,back),x1,max(front,back))
                    if allowed.covers(room) and not room.intersects(entry_clear):
                        pods.append((room,x0,x1,front,back,side))
                        break
        # Treat each room as solid while checking the corridor. Doors can only add
        # connections; this is a conservative check for a radius-0.42 m player.
        walk_space=_component(local.buffer(-.47,join_style=2),spawn)
        if pods and walk_space is not None:
            public=walk_space.difference(unary_union([pod[0].buffer(.49,join_style=2) for pod in pods]))
            reachable=_component(public,spawn)
            if reachable is None or reachable.distance(spawn)>.01 or reachable.distance(lift)>.01:
                pods=[]
            else:
                pods=[p for p in pods if reachable.covers(Point((p[1]+p[2])/2,p[3]-p[5]*.66))]
    if pods:result['circulation']='走廊及独立房间'
    for floor in range(floors):
        if not pods:
            center=core.representative_point()
            rx,ry=world(center.x,center.y)
            result['rooms'].append({'floor':floor,'x':rx,'y':ry,'name':'开放大厅' if floor==0 else '开放楼层'})
            continue
        for j,(geom,x0,x1,front,back,side) in enumerate(pods):
            middle=(x0+x1)/2;gap=min(opening,(x1-x0)*.57);doorx=middle
            # Encode a physical gap aligned with the central clear route.
            segments=[((x0,front),(doorx-gap/2,front)),((doorx+gap/2,front),(x1,front)),
                      ((x1,front),(x1,back)),((x1,back),(x0,back)),((x0,back),(x0,front))]
            for a,b in segments:
                result['walls'].append({'a':world(*a),'b':world(*b),'floor':floor})
            label=Point(middle,front+(back-front)*.30)
            rx,ry=world(label.x,label.y)
            result['rooms'].append({'floor':floor,'x':rx,'y':ry,'name':f'{room_name} {(floor+1)*100+j+1}'})
            ow,od=OBJECT_SIZE[object_kind];furniture_y=back-side*(od/2+.46)
            count=2 if x1-x0>=ow*2+2.8 and usage!='附属' else 1
            for slot in range(count):
                px=middle+(slot-(count-1)/2)*(ow+.6)+rng.uniform(-.12,.12)
                footprint=box(px-ow/2,furniture_y-od/2,px+ow/2,furniture_y+od/2)
                if not geom.buffer(-.22).covers(footprint) or label.distance(footprint)<.62:continue
                fx,fy=world(px,furniture_y)
                result['furniture'].append({'x':fx,'y':fy,'w':ow,'d':od,'angle':round(angle,6),'floor':floor,'kind':object_kind})
    return result
