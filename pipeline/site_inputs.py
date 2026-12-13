"""Local DEM mosaics and optional reference river paths for build_site."""
import json
from pathlib import Path

import numpy as np
import tifffile

SPACING = 1 / 3600.0
NODATA = -32768


def tile_origin(tile):
    return int(tile[1:3]) * (1 if tile[0] == 'N' else -1), int(tile[4:7]) * (1 if tile[3] == 'E' else -1)


def load_dem(tiles, raw=Path('data/raw')):
    origins = [tile_origin(t) for t in tiles]
    south = min(lat for lat, lon in origins)
    west = min(lon for lat, lon in origins)
    north = max(lat for lat, lon in origins) + 1
    east = max(lon for lat, lon in origins) + 1
    mosaic = np.full(((north - south) * 3600, (east - west) * 3600), NODATA, np.float32)
    for tile, (lat, lon) in zip(tiles, origins):
        filename = raw / f'{tile}.tif'
        if not filename.exists():
            filename = raw / f'Copernicus_DSM_COG_10_{tile[:3]}_00_{tile[3:]}_00_DEM.tif'
        data = tifffile.imread(filename)
        if data.shape != (3600, 3600):
            raise ValueError(f'{filename}: expected a 3600 x 3600 GLO-30 tile')
        r, c = (north - lat - 1) * 3600, (lon - west) * 3600
        mosaic[r:r + 3600, c:c + 3600] = data
    return mosaic, south, west, north


def reference_path(filename, dem, north, west, latitude, spacing_m=60.0):
    doc = json.loads(Path(filename).read_text())
    if doc['type'] == 'FeatureCollection':
        if len(doc['features']) != 1:
            raise ValueError('path_geojson must contain exactly one LineString')
        doc = doc['features'][0]
    if doc['type'] == 'Feature':
        doc = doc['geometry']
    if doc['type'] != 'LineString':
        raise ValueError('path_geojson must be a lon/lat LineString')
    coords = np.asarray(doc['coordinates'], dtype=float)
    if coords.ndim != 2 or coords.shape[0] < 2 or coords.shape[1] != 2 or not np.isfinite(coords).all():
        raise ValueError('path_geojson needs at least two finite lon/lat coordinates')
    lon, lat = coords.T
    distance = np.r_[0, np.cumsum(np.hypot(np.diff(lon) * 111320 * np.cos(np.radians(latitude)), np.diff(lat) * 111320))]
    keep = np.r_[True, np.diff(distance) > 0]
    if distance[-1] <= 0:
        raise ValueError('path_geojson has zero length')
    d = np.r_[np.arange(0, distance[-1], spacing_m), distance[-1]]
    lon = np.interp(d, distance[keep], lon[keep]); lat = np.interp(d, distance[keep], lat[keep])
    rows = np.rint((north - lat) / SPACING).astype(int); cols = np.rint((lon - west) / SPACING).astype(int)
    if np.any((rows < 0) | (rows >= dem.shape[0]) | (cols < 0) | (cols >= dem.shape[1])):
        raise ValueError('path_geojson leaves the DEM mosaic')
    ground = dem[rows, cols]
    if np.any(ground == NODATA) or not np.isfinite(ground).all():
        raise ValueError('path_geojson crosses missing DEM data')
    return [dict(lat=float(y), lon=float(x), z=float(z), d_km=float(k / 1000)) for y, x, z, k in zip(lat, lon, ground, d)]
