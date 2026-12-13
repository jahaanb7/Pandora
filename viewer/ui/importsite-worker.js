// Classic worker keeps the installed UMD reader local; all raster and routing work stays off the UI thread.
importScripts('../node_modules/geotiff/dist-browser/geotiff.js');
const moduleReady = import('./importsite.js');
let dem, overview;
self.onmessage = async ({ data }) => {
  try {
    const api = await moduleReady;
    const progress = message => self.postMessage({ progress: message });
    if (data.file) {
      dem = await api.readDem(data.file);
      progress('Preparing terrain overview…');
      overview = api.downsample(dem, 120, 1024);
      if (overview.rows < 3 || overview.cols < 3) throw new Error('This map is too small for a terrain overview.');
      self.postMessage({ overview });
    } else if (data.pick) {
      const files = api.buildSite(dem, overview, data.pick, progress);
      self.postMessage({ files }, Object.values(files).filter(value => value instanceof ArrayBuffer));
    }
  } catch (e) { self.postMessage({ error: e.message || 'This elevation file could not be imported.' }); }
};
