"""Offline input checks: python -m unittest discover -s pipeline -p 'test_site_inputs.py'."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from site_inputs import load_dem, reference_path, tile_origin, NODATA


class SiteInputsTest(unittest.TestCase):
    def test_mosaic_origins_seams_and_missing_tile(self):
        def read(filename):
            value = {'N28E085': 10, 'N27E085': 20, 'N27E084': 30}[Path(filename).stem]
            return np.broadcast_to(np.float32(value), (3600, 3600))
        with patch('site_inputs.tifffile.imread', side_effect=read), patch('pathlib.Path.exists', return_value=True):
            a, south, west, north = load_dem(['N28E085', 'N27E085', 'N27E084'])
        self.assertEqual((south, west, north), (27, 84, 29))
        self.assertEqual(a.shape, (7200, 7200))
        self.assertEqual(a[3599, 3600], 10)
        self.assertEqual(a[3600, 3600], 20)
        self.assertEqual(a[3600, 3599], 30)
        self.assertEqual(a[3599, 3599], NODATA)
        self.assertEqual(tile_origin('S01W002'), (-1, -2))

    def test_reference_sampling_and_coverage(self):
        with tempfile.TemporaryDirectory() as tmp:
            filename = Path(tmp) / 'path.geojson'
            filename.write_text(json.dumps({'type': 'LineString', 'coordinates': [[85, 28], [85, 28], [85, 27.999]]}))
            dem = np.arange(25, dtype=np.float32).reshape(5, 5)
            path = reference_path(filename, dem, 28, 85, 28)
            self.assertEqual(len(path), 3)
            self.assertAlmostEqual(path[1]['d_km'], .06)
            self.assertAlmostEqual(path[-1]['d_km'], .11132)
            self.assertEqual([p['z'] for p in path], [0, 10, 20])
            dem[2, 0] = NODATA
            with self.assertRaisesRegex(ValueError, 'missing DEM'):
                reference_path(filename, dem, 28, 85, 28)
            with self.assertRaisesRegex(ValueError, 'leaves the DEM'):
                reference_path(filename, dem, 29, 85, 28)


if __name__ == '__main__':
    unittest.main()
