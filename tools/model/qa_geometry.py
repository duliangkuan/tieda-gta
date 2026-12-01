"""Audit the actual campus scene's floor geometry and keyboard entrances.

Usage: python qa_geometry.py [--input build/main-tour.json] [--report build/quality.json]
Requires Shapely 2 and Node.js for the production walk controller.
"""
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from time import monotonic
import argparse
import hashlib
import json
import math
import os
import subprocess

from shapely import from_wkb, make_valid
from shapely.geometry import LineString, Point, Polygon, box
from shapely.affinity import rotate, translate
from shapely.ops import unary_union
from shapely.strtree import STRtree

HERE = Path(__file__).resolve().parent
SURVEY_RADIUS = .23
WALL_HALF = .065
DATA_EPS = .012  # The generated primary outline is rounded to centimetres.
POINT_EPS = .001
COMFORT_RADIUS = .35  # Secondary sensitivity check, not the player's actual size.


def parts_of(geom):
    if geom.is_empty:
        return []
    if geom.geom_type == 'Polygon':
        return [geom]
    return [p for g in getattr(geom, 'geoms', ()) for p in parts_of(g)]


def floor_polys(b, f):
    key=str(f)
    return [Polygon(r[0], r[1:]) for r in b.get('floorParts',{}).get(key, [
        b.get('floorRings',{}).get(key,b['rings'])])]


def lifts(b, f):
    options=b.get('floorLiftOptions',{}).get(str(f),[])
    prescribed=b.get('floorLifts',{}).get(str(f),b.get('lift'))
    return list(dict.fromkeys(tuple(p) for p in [*options, prescribed] if p is not None))


def by_floor(items):
    groups=defaultdict(list)
    for item in items:
        groups[item['floor']].append(item)
    return groups


@lru_cache(maxsize=2048)
def item_polygon(data):
    x,y,w,d,angle=data
    return translate(rotate(box(-w/2,-d/2,w/2,d/2),angle,use_radians=True),x,y)


@lru_cache(maxsize=160)
def free_space(key, walls, items, radius):
    floor=from_wkb(key)
    shell=floor.buffer(-radius-WALL_HALF,quad_segs=8)
    wall_shapes=[LineString([a,b]).buffer(radius+WALL_HALF,quad_segs=8) for a,b in walls]
    furniture=[item_polygon(k).buffer(radius,quad_segs=8) for k in items]
    return parts_of(shell.difference(unary_union([*wall_shapes,*furniture])))


def components_at(p,components):
    point=Point(p)
    return {i for i,g in enumerate(components) if g.distance(point)<=POINT_EPS}


def keyboard_entrances(scene):
    # Use the same module and simulation step as the viewer. Try each physical
    # doorway as primary once; every other door remains in its true position.
    script="""
import fs from 'node:fs';
const {createWalker}=await import(process.argv[2]);
const buildings=JSON.parse(fs.readFileSync(process.argv[3],'utf8')).buildings;
const camera={position:{set(){}},rotation:{set(){}},near:.35,updateProjectionMatrix(){}};
const walker=createWalker({camera}),result=[];
for(const b of buildings){
  const ds=[b,...(b.extraDoors||[])],seen=new Set();
  for(let i=0;i<ds.length;i++){
    const d=ds[i],key=d.door.map(n=>n.toFixed(2)).join('/');
    if(seen.has(key))continue;
    seen.add(key);
    const view=i===0?b:{...b,door:d.door,inside:d.inside,doorWidth:d.doorWidth||b.doorWidth,
      extraDoors:ds.filter(v=>v!==d).map(v=>({door:v.door,inside:v.inside,doorWidth:v.doorWidth}))};
    if(!walker.enter(view)){result.push({uid:b.uid,index:i,error:'enter returned false'});continue;}
    const start=walker.pose(),trace=[[start.x,start.y]];
    walker.key('KeyW',true);
    for(let k=0;k<55;k++){
      walker.update(1/60); const p=walker.pose();trace.push([p.x,p.y]);
    }
    walker.key('KeyW',false);const end=walker.pose();
    result.push({uid:b.uid,index:i,start,end,trace,door:d.door,
      radius:Math.max(.12,Math.min(.27,(view.doorWidth||2.2)*.23))});
    walker.exit();
  }
}
console.log(JSON.stringify(result));
"""
    proc=subprocess.run(['node','--input-type=module','-',(HERE.parents[1]/'src'/'campus'/'walk.js').as_uri(),str(scene)],
                        input=script,text=True,encoding='utf-8',capture_output=True,check=True)
    return json.loads(proc.stdout)


def audit(scene,out):
    start=monotonic()
    raw=scene.read_bytes()
    plan=json.loads(raw)
    buildings=plan['buildings']
    entries=defaultdict(list)
    for row in keyboard_entrances(scene):
        entries[row['uid']].append(row)
    issues=[];counts=Counter();narrow=[]
    def issue(code,b,f,**extra):
        issues.append({'code':code,'uid':b['uid'],'name':b['name'],'floor':f,**extra})
    # Closed courtyard voids and the drive-through beneath Chunhui stay empty.
    ground=[];owners=[]
    for b in buildings:
        for poly in floor_polys(b,0):
            ground.append(poly);owners.append(b['uid'])
        for ring in b.get('portalColumnFootprints',[]):
            ground.append(Polygon(ring));owners.append(b['uid'])
    neighbors=STRtree(ground)
    def neighbors_touched(g,b):
        return sorted({owners[i] for i in neighbors.query(g,predicate='intersects') if owners[i]!=b['uid']})

    for b in buildings:
        counts['buildings']+=1
        floor_set=set(range(-b.get('basements',0),b['levels']))
        wall_levels=by_floor(b.get('walls',[]));item_levels=by_floor(b.get('furniture',[]));room_levels=by_floor(b.get('rooms',[]))
        for out_of_bounds in (set(wall_levels)|set(item_levels)|set(room_levels))-floor_set:
            issue('record_on_missing_floor',b,out_of_bounds)
        actual_radius=min(.27,max(.12,b.get('doorWidth',2.2)*.23))
        portal=b.get('throughPortal',{})
        if len(portal.get('pathEndpoints',[]))==2:
            route=LineString(portal['pathEndpoints']).buffer(actual_radius)
            blocked_by=neighbors_touched(route,b)
            if any(p.intersects(route) for p in floor_polys(b,0)) or any(Polygon(r).intersects(route) for r in b.get('portalColumnFootprints',[])) or blocked_by:
                issue('through_court_axis_blocked',b,0,neighbors=blocked_by)
            else:counts['open_court_axes_clear']+=1
        for f in sorted(floor_set):
            counts['floors']+=1
            raw_parts=floor_polys(b,f)
            if any(p.is_empty or not p.is_valid for p in raw_parts):
                issue('invalid_floor_polygon',b,f)
            floor=unary_union([make_valid(p) for p in raw_parts])
            if len(parts_of(floor))>1:counts['multiwing_floors']+=1
            safe=floor.buffer(DATA_EPS)
            walls=tuple((tuple(w['a']),tuple(w['b'])) for w in wall_levels[f])
            items=tuple(tuple(o.get(k,0) for k in ('x','y','w','d','angle')) for o in item_levels[f])
            rooms=[(r['name'],(r['x'],r['y'])) for r in room_levels[f]]
            lift_points=lifts(b,f)
            if not lift_points:issue('no_landing',b,f)
            if not rooms:issue('no_room_label',b,f)
            counts['walls']+=len(walls);counts['furniture']+=len(items);counts['room_labels']+=len(rooms);counts['landings']+=len(lift_points)
            structural_columns=[Polygon(r) for r in b.get('portalColumnFootprints',[])] if f==0 else []
            original=Polygon(b['rings'][0],b['rings'][1:])
            for idx,(a,end) in enumerate(walls):
                line=LineString([a,end])
                if wall_levels[f][idx].get('kind')=='架空层柱边界':
                    # Freestanding pier collisions in an open passage are outdoors.
                    # Check they coincide with their rendered footprint, not a wing floor.
                    if not original.buffer(DATA_EPS).covers(line) or not any(col.boundary.buffer(DATA_EPS).covers(line) for col in structural_columns):
                        issue('unmatched_open_court_pier_edge',b,f,index=idx,a=a,b_end=end)
                    counts['verified_open_court_pier_edges']+=1
                    continue
                if not safe.covers(line):issue('wall_outside_footprint',b,f,index=idx,a=a,b_end=end)
            for idx,data in enumerate(items):
                if data[2]<=0 or data[3]<=0 or not safe.covers(item_polygon(data)):
                    issue('furniture_outside_footprint',b,f,index=idx,box=data)
            graph_results={}
            for rad in sorted({SURVEY_RADIUS,round(actual_radius,6),COMFORT_RADIUS}):
                components=free_space(floor.wkb,walls,items,rad)
                available=set();bad_lifts=[]
                for pos in lift_points:
                    belongs=components_at(pos,components)
                    if not belongs:bad_lifts.append(pos)
                    available.update(belongs)
                bad_rooms=[]
                for label,pos in rooms:
                    comps=components_at(pos,components)
                    if not (comps & available):bad_rooms.append((label,pos,'blocked_point' if not comps else 'disconnected_component'))
                graph_results[rad]=(components,available,bad_lifts,bad_rooms)
            comps,accessible,bad_lifts,bad_rooms=graph_results[SURVEY_RADIUS]
            for pos in bad_lifts:issue('landing_blocked',b,f,pos=pos,body_radius_m=SURVEY_RADIUS)
            for label,pos,reason in bad_rooms:issue('room_unreachable',b,f,room=label,pos=pos,reason=reason,body_radius_m=SURVEY_RADIUS)
            actual,reachable_actual,actual_lifts,actual_rooms=graph_results[round(actual_radius,6)]
            for pos in actual_lifts:
                if pos not in bad_lifts:issue('landing_too_narrow_for_viewer',b,f,pos=pos,body_radius_m=actual_radius)
            for label,pos,reason in actual_rooms:
                if not any(n==label and q==pos for n,q,_ in bad_rooms):
                    issue('room_too_narrow_for_viewer',b,f,room=label,pos=pos,reason=reason,body_radius_m=actual_radius)
            counts['room_labels_reachable_at_0.23m']+=len(rooms)-len(bad_rooms)
            counts['room_labels_reachable_at_viewer_radius']+=len(rooms)-len(actual_rooms)
            _,_,_,comfort_rooms=graph_results[COMFORT_RADIUS]
            counts['room_labels_reachable_at_0.35m']+=len(rooms)-len(comfort_rooms)
            for label,pos,reason in comfort_rooms:
                if reason=='disconnected_component' and not any(n==label and q==pos for n,q,_ in actual_rooms):
                    narrow.append({'uid':b['uid'],'floor':f,'room':label,'note':'room label remains clear at .35m but the route no longer connects to a .35m landing'})
            if f!=0:continue
            for record in entries[b['uid']]:
                counts['doors_tested']+=1;idx=record['index']
                if 'error' in record:
                    issue('walk_enter_rejected',b,f,door_index=idx);continue
                origin=record['start'];end=record['end'];trace=LineString(record['trace'])
                start_point=Point(origin['x'],origin['y'])
                if origin['zone']!='外侧':issue('spawn_not_outside',b,f,door_index=idx,zone=origin['zone'])
                expected=Point(record['door'])
                if trace.distance(expected)>max(.26,.5*b.get('doorWidth',2.2)):
                    issue('tested_wrong_door',b,f,door_index=idx,nearest_distance_m=round(trace.distance(expected),3))
                if end['zone']!='室内':issue('keyboard_failed_to_enter',b,f,door_index=idx,end_zone=end['zone'])
                else:counts['keyboard_entered']+=1
                if not (components_at((end['x'],end['y']),actual)&reachable_actual):
                    issue('door_landing_disconnected',b,f,door_index=idx,pos=[end['x'],end['y']])
                entry_radius=record['radius']
                spawned=neighbors_touched(start_point.buffer(entry_radius),b)
                corridor=neighbors_touched(trace.buffer(entry_radius,quad_segs=8),b)
                if spawned:issue('spawn_intersects_neighbor',b,f,door_index=idx,neighbors=spawned,pos=record['trace'][0])
                if corridor:issue('entry_path_intersects_neighbor',b,f,door_index=idx,neighbors=corridor)

    by_issue=Counter(i['code'] for i in issues)
    report={'ok':not issues,'scene':scene.name,'input_sha256':hashlib.sha256(raw).hexdigest(),
      'methods':{'units':'metres','survey_body_radius_m':SURVEY_RADIUS,'wall_half_thickness_m':WALL_HALF,
                 'viewer_body_radius':'clamp(doorWidth × .23, .12, .27) as in walk.js',
                 'footprint_precision_allowance_m':DATA_EPS,'connectivity_allowance_m':POINT_EPS,
                 'navigation':'Connected components of eroded per-floor shells minus buffered actual wall segments and rotated furniture. Each wing has its own landings.',
                 'entry':'Actual createWalker and W key for 55/60s from the exterior, with swept body checked against every other ground-level building.'},
      'counts':dict(counts),'issues_count':len(issues),'issues_by_code':dict(by_issue),'issues':issues,
      'tight_route_sensitivity':{'radius_m':COMFORT_RADIUS,'count':len(narrow),'observations':narrow},
      'elapsed_seconds':round(monotonic()-start,2)}
    out.parent.mkdir(parents=True,exist_ok=True)
    temp=out.with_suffix(out.suffix+'.tmp')
    temp.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');os.replace(temp,out)
    print(json.dumps({k:report[k] for k in ('ok','input_sha256','counts','issues_count','issues_by_code','elapsed_seconds')},ensure_ascii=False))
    return 0 if not issues else 1


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input',type=Path,default=HERE.parents[1]/'data'/'campus'/'main-tour.json')
    parser.add_argument('--report',type=Path,default=HERE.parents[1]/'build'/'model'/'quality.json')
    args=parser.parse_args()
    raise SystemExit(audit(args.input.resolve(),args.report.resolve()))
