"""The outlines of the countries: sample points for distances between territories, and coasts."""
import json
import math

PER_COUNTRY = 150  # points spread along the whole outline
ISLANDS = 40       # largest separate pieces that get at least one point


def decode_arcs(topology):
    (sx, sy), (tx, ty) = topology["transform"]["scale"], topology["transform"]["translate"]
    arcs = []
    for deltas in topology["arcs"]:
        x = y = 0
        points = []
        for dx, dy in deltas:
            x, y = x + dx, y + dy
            points.append((y * sy + ty, x * sx + tx))  # latitude, longitude
        arcs.append(points)
    return arcs


def ring(indices, arcs):
    points = []
    for index in indices:
        arc = arcs[index] if index >= 0 else arcs[~index][::-1]
        points.extend(arc if not points else arc[1:])
    return points


def length(a, b):
    mean = math.radians((a[0] + b[0]) / 2)
    dlng = (b[1] - a[1] + 180) % 360 - 180
    return math.hypot(b[0] - a[0], dlng * math.cos(mean))


def sample(rings):
    sizes = [sum(length(a, b) for a, b in zip(r, r[1:])) for r in rings]
    step = sum(sizes) / PER_COUNTRY or 1
    largest = set(sorted(range(len(rings)), key=lambda i: -sizes[i])[:ISLANDS])
    chosen = []
    for index, points in enumerate(rings):
        if index in largest:
            chosen.append(points[0])
        walked = 0.0
        for a, b in zip(points, points[1:]):
            walked += length(a, b)
            if walked >= step:
                chosen.append(b)
                walked = 0.0
    return [[round(lat, 2), round(lng, 2)] for lat, lng in dict.fromkeys(chosen)]


def polygons(shape):
    return shape["arcs"] if shape["type"] == "MultiPolygon" else [shape["arcs"]]


def outlines(world_path, ids_by_number):
    """{country id: [[lat, lng], ...]} from the world-atlas TopoJSON."""
    with open(world_path, encoding="utf-8") as handle:
        topology = json.load(handle)
    arcs = decode_arcs(topology)
    rings = {}
    for shape in topology["objects"]["countries"]["geometries"]:
        cid = ids_by_number.get(shape.get("id"))
        if cid:
            rings.setdefault(cid, []).extend(ring(polygon[0], arcs) for polygon in polygons(shape))
    return {cid: sample(found) for cid, found in sorted(rings.items())}


def coasts(world_path, ids_by_number):
    """{country id: [line, ...]}, each line [(lat, lng), ...]: its outline where no other country follows."""
    with open(world_path, encoding="utf-8") as handle:
        topology = json.load(handle)
    arcs = decode_arcs(topology)
    owners = {}  # arc → the shapes it outlines
    for shape in topology["objects"]["countries"]["geometries"]:
        for polygon in polygons(shape):
            for index in sum(polygon, []):
                owners.setdefault(max(index, ~index), []).append(ids_by_number.get(shape.get("id")))
    lines = {}
    for index, found in owners.items():
        if len(found) == 1 and found[0]:
            lines.setdefault(found[0], []).append(arcs[index])
    return lines
