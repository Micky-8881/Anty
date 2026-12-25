"""The picture of the Earth under the map: NASA Blue Marble with sea bed, cut in sheets.

Usage: python3 tools/ground.py RAW_DIR
Downloads the tiles that RAW_DIR/bluemarble lacks (Web Mercator, 256 px; about
80 MB) and writes app/ground/<level>/<column>-<row>.webp and index.json. A sheet
is 2048 px wide, so level z has 2^(z-3) of them per side: one for the whole
world at level 3, and so on up to level 7. The two closest are kept only where
there is land; elsewhere the page shows the level before.
"""
import concurrent.futures
import json
import math
import os
import shutil
import sys

import numpy
from PIL import Image, ImageDraw

HERE = os.path.dirname(__file__)
OUT = os.path.join(HERE, "..", "app", "ground")
WORLD = os.path.join(HERE, "..", "app", "data", "world.json")
TILES = "https://s3.amazonaws.com/com.modestmaps.bluemarble/{z}-r{row}-c{column}.jpg"
SIDE = 2048
PER_SHEET = SIDE // 256
QUALITY = {3: 80, 4: 78, 5: 76, 6: 74, 7: 68}
KEPT = {6: (-58.0, 80.0), 7: (-56.5, 76.0)}  # latitudes worth a close look: no Antarctica, no polar ice
# The source has no sea bed here (one flat colour with straight edges): west, east, north limit.
BLANK_SEA = (-76.0, 95.0, -59.9)
FLAT = (2, 5, 20)
COARSE = 16
SOURCE = {"name": "NASA Blue Marble: imagen del mundo con relieve y fondo del mar", "year": 2004,
          "url": "https://visibleearth.nasa.gov/collection/1484/blue-marble", "license": "dominio público"}


def mercator_row(lat, size):
    """Height of a latitude in a square Web Mercator picture of `size` pixels."""
    return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * size


def land_sheets(world_path, level):
    """Sheets of a level where some land is drawn, as (column, row)."""
    sys.path.insert(0, HERE)
    from outlines import decode_arcs, polygons, ring

    side, cell = 2 ** (level - 3), 64
    size = side * cell
    with open(world_path, encoding="utf-8") as handle:
        topology = json.load(handle)
    arcs = decode_arcs(topology)
    picture = Image.new("1", (size, size))
    draw = ImageDraw.Draw(picture)
    for shape in topology["objects"]["countries"]["geometries"]:
        for polygon in polygons(shape) if shape.get("arcs") else []:
            points = [((lng + 180) / 360 * size, mercator_row(max(-85, min(85, lat)), size))
                      for lat, lng in ring(polygon[0], arcs)]
            if max(x for x, _ in points) - min(x for x, _ in points) < size * 0.6:  # not one that wraps round
                draw.polygon(points, fill=1, outline=1)
            else:
                draw.line(points, fill=1)
    top, bottom = (mercator_row(lat, size) for lat in reversed(KEPT[level]))
    grid = numpy.array(picture)
    grid[:int(top)] = False
    grid[int(bottom):] = False
    return [(column, row) for row in range(side) for column in range(side)
            if grid[row * cell:(row + 1) * cell, column * cell:(column + 1) * cell].any()]


def download(raw, level, wanted):
    """Fetch the missing tiles of the wanted sheets."""
    import requests
    from fetch import UA

    folder = os.path.join(raw, "bluemarble", f"z{level}")
    os.makedirs(folder, exist_ok=True)
    tiles = [(row * PER_SHEET + r, column * PER_SHEET + c) for column, row in wanted
             for r in range(PER_SHEET) for c in range(PER_SHEET)]
    missing = [t for t in tiles if not os.path.exists(os.path.join(folder, f"{t[0]}-{t[1]}.jpg"))]
    session = requests.Session()
    session.headers["User-Agent"] = UA
    session.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=16))

    def fetch(tile):
        for _ in range(4):
            try:
                answer = session.get(TILES.format(z=level, row=tile[0], column=tile[1]), timeout=60)
            except requests.RequestException:
                continue
            if answer.ok:
                with open(os.path.join(folder, f"{tile[0]}-{tile[1]}.jpg"), "wb") as handle:
                    handle.write(answer.content)
                return True
            if answer.status_code in (403, 404):
                return False
        return False

    if missing:
        with concurrent.futures.ThreadPoolExecutor(16) as pool:
            got = sum(pool.map(fetch, missing))
        print(f"level {level}: {got} tiles downloaded, {len(missing) - got} not there", flush=True)


def lift(picture):
    """Brighten the land and calm the blue of the sea, so that icons stand out on both."""
    pixels = numpy.asarray(picture, dtype=numpy.float32) / 255
    red, blue = pixels[..., 0], pixels[..., 2]
    # 1 on open sea, 0 on land, and a soft step between them along the coast
    sea = numpy.clip((blue - red * 1.25 - 0.03) / 0.05, 0, 1)[..., None]
    land_tone = numpy.power(pixels, 0.8) * 1.08
    land_tone = numpy.minimum(land_tone, 0.72 + (land_tone - 0.72) * 0.4)  # snow should not dazzle
    floor = numpy.array([0.02, 0.05, 0.1], dtype=numpy.float32)  # nor the abyss look like a hole
    sea_tone = floor + (1 - floor) * numpy.power(pixels, 0.95) * numpy.array([0.95, 0.95, 0.82], dtype=numpy.float32)
    mixed = land_tone * (1 - sea) + sea_tone * sea
    return Image.fromarray((numpy.clip(mixed, 0, 1) * 255 + 0.5).astype(numpy.uint8))


def assemble(raw, level, column, row, parent=None):
    """One sheet from its tiles; a tile the source lacks is taken from the level above."""
    sheet = Image.new("RGB", (SIDE, SIDE))
    if parent is not None:
        half = SIDE // 2
        left, top = (column % 2) * half, (row % 2) * half
        sheet = parent.crop((left, top, left + half, top + half)).resize((SIDE, SIDE), Image.Resampling.BICUBIC)
    for r in range(PER_SHEET):
        for c in range(PER_SHEET):
            path = os.path.join(raw, "bluemarble", f"z{level}", f"{row * PER_SHEET + r}-{column * PER_SHEET + c}.jpg")
            if os.path.exists(path):
                with Image.open(path) as tile:
                    sheet.paste(tile.convert("RGB"), (c * 256, r * 256))
    return sheet


def fill_gaps(raw, level):
    """Level 6 has no parent here: paint its missing tiles with the colour of the neighbours."""
    folder = os.path.join(raw, "bluemarble", f"z{level}")
    for row in range(2 ** level):
        for column in range(2 ** level):
            path = os.path.join(folder, f"{row}-{column}.jpg")
            if os.path.exists(path):
                continue
            around = [os.path.join(folder, f"{row + r}-{(column + c) % 2 ** level}.jpg")
                      for r, c in ((0, -1), (0, 1), (-1, 0), (1, 0))]
            colours = [numpy.asarray(Image.open(p).convert("RGB")).mean(axis=(0, 1)) for p in around if os.path.exists(p)]
            yield row, column, tuple(int(v) for v in numpy.mean(colours, axis=0))


def is_flat(pixels):
    return (abs(pixels.astype(int) - FLAT) <= 5).all(axis=-1)


def southern_sea(raw):
    """Colours that continue the sea around BLANK_SEA over it, for level 6 at 1/COARSE of its size."""
    small = 256 // COARSE
    side = 64 * small
    whole = numpy.zeros((side, side, 3), dtype=numpy.float32)
    flat = numpy.zeros((side, side), dtype=bool)
    top = int(mercator_row(-55, 64))
    for row in range(top, 60):
        for column in range(64):
            path = os.path.join(raw, "bluemarble", "z6", f"{row}-{column}.jpg")
            if os.path.exists(path):
                with Image.open(path) as tile:
                    pixels = numpy.asarray(tile.convert("RGB"))
                part = (slice(row * small, (row + 1) * small), slice(column * small, (column + 1) * small))
                cells = pixels.reshape(small, COARSE, small, COARSE, 3).swapaxes(1, 2)
                whole[part] = cells.mean(axis=(2, 3))
                flat[part] = is_flat(cells).mean(axis=(2, 3)) > 0.5
    west, east, north = BLANK_SEA
    inside = numpy.zeros_like(flat)
    inside[int(mercator_row(north, side)):, int((west + 180) / 360 * side):int((east + 180) / 360 * side)] = True
    south = slice(top * small, 60 * small)  # the only rows that matter below
    world, blank = whole[south], (flat & inside)[south]
    snow = world.min(axis=2) > 90  # ice must not bleed into the sea
    known = ~blank & ~snow & (world.sum(axis=2) > 0)
    near_edge = numpy.arange(len(world))[:, None] < int(mercator_row(-62, side)) - top * small
    world[blank] = world[known & near_edge].mean(axis=0)
    for _ in range(1500):  # each blank cell drifts to the mean of its neighbours
        near = [numpy.roll(world, step, axis) for step, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1))]
        sure = [numpy.roll(known | blank, step, axis)[..., None] for step, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1))]
        mean = sum(n * s for n, s in zip(near, sure)) / numpy.maximum(1, sum(s.astype(numpy.float32) for s in sure))
        world[blank] = mean[blank]
    return whole, inside


def paint_blank_sea(sheet, column, row, southern):
    """Replace the flat colour of BLANK_SEA in a level 6 sheet."""
    world, inside = southern
    cells = SIDE // COARSE
    part = (slice(row * cells, (row + 1) * cells), slice(column * cells, (column + 1) * cells))
    if not inside[part].any():
        return sheet
    pixels = numpy.asarray(sheet)
    fill = Image.fromarray(world[part].astype(numpy.uint8)).resize((SIDE, SIDE), Image.Resampling.BICUBIC)
    where = Image.fromarray(is_flat(pixels) & numpy.asarray(
        Image.fromarray(inside[part]).resize((SIDE, SIDE), Image.Resampling.NEAREST)))
    return Image.composite(fill, sheet, where.convert("L"))


def save(picture, level, column, row):
    folder = os.path.join(OUT, str(level))
    os.makedirs(folder, exist_ok=True)
    lift(picture).save(os.path.join(folder, f"{column}-{row}.webp"), "WEBP", quality=QUALITY[level], method=6)
    return f"{column}-{row}"


def close_sheets(task):
    """Save a level 6 sheet and the level 7 ones under it; return it at half size."""
    raw, column, row, kept, wanted, gaps, southern = task
    sheet = assemble(raw, 6, column, row)
    for r, c, colour in gaps:
        if r // PER_SHEET == row and c // PER_SHEET == column:
            sheet.paste(colour, ((c % PER_SHEET) * 256, (r % PER_SHEET) * 256,
                                 (c % PER_SHEET + 1) * 256, (r % PER_SHEET + 1) * 256))
    sheet = paint_blank_sea(sheet, column, row, southern)
    if kept:
        save(sheet, 6, column, row)
    for x, y in wanted:
        save(assemble(raw, 7, x, y, sheet), 7, x, y)
    return column, row, sheet.resize((SIDE // 2, SIDE // 2), Image.Resampling.LANCZOS)


def main(raw):
    sys.path.insert(0, HERE)
    near, close = land_sheets(WORLD, 6), land_sheets(WORLD, 7)
    every = [(column, row) for row in range(8) for column in range(8)]
    download(raw, 6, every)
    download(raw, 7, close)
    gaps, southern = list(fill_gaps(raw, 6)), southern_sea(raw)
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    tasks = [(raw, column, row, (column, row) in near,
              [(x, y) for x, y in close if (x // 2, y // 2) == (column, row)], gaps, southern) for column, row in every]
    middle = Image.new("RGB", (SIDE * 4, SIDE * 4))
    with concurrent.futures.ProcessPoolExecutor() as pool:
        for column, row, small in pool.map(close_sheets, tasks):
            middle.paste(small, (column * SIDE // 2, row * SIDE // 2))
    levels = {6: near, 7: close}
    for level in (5, 4, 3):
        side = 2 ** (level - 3)
        picture = middle.resize((side * SIDE, side * SIDE), Image.Resampling.LANCZOS)
        levels[level] = [(column, row) for row in range(side) for column in range(side)]
        for column, row in levels[level]:
            save(picture.crop((column * SIDE, row * SIDE, (column + 1) * SIDE, (row + 1) * SIDE)), level, column, row)
    index = {"side": SIDE, "levels": {str(level): [f"{column}-{row}" for column, row in levels[level]]
                                      for level in sorted(levels)}}
    with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as handle:
        json.dump(index, handle, separators=(",", ":"))
    path = os.path.join(HERE, "..", "app", "data", "sources.json")
    with open(path, encoding="utf-8") as handle:
        sources = json.load(handle)
    sources["blue-marble"] = SOURCE
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(sources, handle, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1])
