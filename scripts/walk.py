"""Generate the private, offline Rostov walking graph from an OSM .pbf extract."""

import gzip
import json
import sys
from pathlib import Path

import osmium

# Coordinates in 10^-7 degrees retain OSM precision and remain exact integers.
WEST, SOUTH, EAST, NORTH = 395500000, 471800000, 398600000, 473300000
ALLOWED = {None, 'yes', 'permissive', 'designated', 'official', 'public'}
PEDESTRIAN = {'footway': 100, 'pedestrian': 100, 'steps': 120, 'path': 112}
LOCAL = {'living_street': 117, 'residential': 145, 'unclassified': 165, 'service': 170}
MAJOR = {'tertiary', 'secondary', 'primary'}
SIDEWALK = {'yes', 'both', 'left', 'right'}
PASSABLE = {None, 'no', 'bollard', 'cycle_barrier', 'entrance', 'kerb', 'block'}


def blocked(tags):
    if tags.get('access') not in ALLOWED or tags.get('foot') not in ALLOWED:
        return True
    if tags.get('barrier') not in PASSABLE and not tags.get('foot'):
        return True
    if tags.get('locked') == 'yes' or tags.get('ford') not in {None, 'no'}:
        return True
    return any(key in tags for key in ('foot:conditional', 'access:conditional', 'hazard'))


def penalty(tags):
    """Cost multiplier in percent, never less than 100. A missing cost forbids travel."""
    kind = tags.get('highway')
    if blocked(tags) or tags.get('area') == 'yes' or tags.get('indoor') == 'yes':
        return None
    if tags.get('construction') or tags.get('smoothness') in {'impassable', 'very_horrible'}:
        return None
    if kind in PEDESTRIAN:
        if tags.get('sac_scale') or tags.get('trail_visibility') in {'bad', 'horrible', 'no'}:
            return None
        return PEDESTRIAN[kind]
    if kind == 'cycleway' and tags.get('foot'):
        return 112
    if kind not in LOCAL and kind not in MAJOR:
        return None
    if tags.get('motorroad') == 'yes' or tags.get('junction') == 'roundabout':
        return None
    if tags.get('service') not in {None, 'alley'}:
        return None
    sidewalk = tags.get('sidewalk') in SIDEWALK or any(
        tags.get('sidewalk:' + side) == 'yes' for side in ('left', 'right', 'both')
    )
    if tags.get('bridge') or tags.get('tunnel') or kind in {'primary', 'secondary'}:
        # A separate sidewalk must be traveled on its own OSM way.
        return 150 if sidewalk else None
    if tags.get('sidewalk') == 'separate':
        return None
    if kind == 'tertiary' and not sidewalk:
        # Penalise minor urban through streets with incomplete sidewalk mapping.
        if tags.get('sidewalk') == 'no' or tags.get('lanes') not in {None, '1', '2'}:
            return None
        if tags.get('maxspeed') not in {None, 'RU:urban', '20', '30', '40', '50', '60'}:
            return None
        return 220
    return 125 if sidewalk else LOCAL[kind]


def inside(loc):
    return loc.valid() and WEST <= loc.x <= EAST and SOUTH <= loc.y <= NORTH


def build(path):
    coords, edges, forbidden, gates = {}, {}, set(), set()
    source = osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY)
    source.with_locations('sparse_mem_array')
    source.with_filter(osmium.filter.KeyFilter(
        'highway', 'barrier', 'access', 'foot', 'locked', 'ford', 'hazard',
        'foot:conditional', 'access:conditional',
    ))
    for obj in source:
        if obj.is_node():
            if inside(obj.location) and blocked(obj.tags):
                tags = dict(obj.tags)
                if tags.pop('barrier', None) == 'gate' and not blocked(tags):
                    gates.add(obj.id)
                else:
                    forbidden.add(obj.id)
            continue
        if not obj.nodes or not any(inside(n.location) for n in obj.nodes):
            continue
        tags = dict(obj.tags)
        cost = penalty(tags)
        if not cost:
            continue
        forward = tags.get('oneway:foot') != '-1' and tags.get('foot:forward') in ALLOWED
        reverse = tags.get('oneway:foot') not in {'yes', '1', 'true'} and tags.get('foot:backward') in ALLOWED
        prev = None
        for n in obj.nodes:
            gate = n.ref in gates and tags.get('highway') not in {'footway', 'pedestrian'}
            if not inside(n.location) or n.ref in forbidden or gate:
                prev = None
                continue
            coords[n.ref] = (n.location.y, n.location.x)
            # Never connect intersecting lines by geometry, or bridge across a blocked node.
            if prev is not None and coords[prev] != coords[n.ref]:
                for a, b, allowed in ((prev, n.ref, forward), (n.ref, prev, reverse)):
                    if allowed:
                        edges[a, b] = min(edges.get((a, b), cost), cost)
            prev = n.ref

    # Keep the strongly connected component of the city centre, so a nearby
    # isolated garden path cannot intercept the snap to a usable street.
    seed = min(coords, key=lambda n: (
        (coords[n][0] - 472220000) ** 2 + 0.46 * (coords[n][1] - 397150000) ** 2
    ))

    def reached(backwards):
        adj = {}
        for a, b in edges:
            if backwards:
                a, b = b, a
            adj.setdefault(a, []).append(b)
        seen = {seed}
        todo = [seed]
        while todo:
            for n in adj.get(todo.pop(), ()):
                if n not in seen:
                    seen.add(n)
                    todo.append(n)
        return seen

    connected = reached(False) & reached(True)
    if len(connected) < 10000:
        raise ValueError('Insufficient coverage. Inspect the extract and centre seed.')
    ids = {n: i for i, n in enumerate(sorted(connected))}
    nodes = [value for n in ids for value in coords[n]]
    pairs = []
    for (a, b), cost in edges.items():
        if a in ids and b in ids:
            reverse_cost = edges.get((b, a), 0)
            if a < b or not reverse_cost:
                pairs.extend([ids[a], ids[b], cost, reverse_cost])
    print(f'{len(ids):,} / {len(coords):,} nodes, {len(pairs)//4:,} segments')
    return nodes, pairs


if __name__ == '__main__':
    data = json.dumps(build(sys.argv[1]), separators=(',', ':')).encode('ascii')
    out = Path(__file__).resolve().parents[1] / 'data' / 'walk.gz'
    out.write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
