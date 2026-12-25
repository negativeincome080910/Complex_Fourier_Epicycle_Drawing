const base = "https://cdn.jsdelivr.net/pyodide/v0.29.3/full/";
async function boot() {
  const sources = [
    "fourier",
    "sampling_contour",
    "image_processing",
    "browser_pipeline",
  ];
  const modules = sources.map(async (name) => {
    const response = await fetch("../" + name + ".py" + self.location.search);
    if (!response.ok) throw Error(name);
    return response.text();
  });
  importScripts(base + "pyodide.js");
  const [py, ...files] = await Promise.all([
    loadPyodide({ indexURL: base, packages: ["numpy", "opencv-python"] }),
    ...modules,
  ]);
  sources.forEach((name, i) => py.FS.writeFile(name + ".py", files[i]));
  py.runPython(`
import numpy as np
from browser_pipeline import Drawing
pipeline = Drawing()
def compute_selected(n, k, selected):
    return pipeline.compute(n, k, selected.to_py())
def load_image(data, height, width):
    return pipeline.load(np.frombuffer(data.to_py(), dtype=np.uint8).reshape(height, width, 4))
`);
  const load = py.globals.get("load_image");
  const detect = py.runPython("pipeline.detect");
  const compute = py.globals.get("compute_selected");
  onmessage = ({
    data: {
      id,
      pixels,
      width,
      height,
      n,
      k,
      method,
      minimum,
      limit,
      selected,
      initialize,
    },
  }) => {
    try {
      if (pixels) load(pixels, height, width);
      // First edit of a preset loads its original pixels without resetting playback.
      if (initialize)
        detect(
          initialize.method,
          initialize.minimum,
          initialize.limit,
        ).destroy();
      const result = method
        ? detect(method, minimum, limit)
        : compute(n, k, selected);
      let values;
      try {
        values = result.toJs();
      } finally {
        result.destroy();
      }
      postMessage(
        { id, values, preview: !!method },
        values.map((v) => (method ? v.buffer : v[3].buffer)),
      );
    } catch (error) {
      console.error(error);
      const detail = String(error.message || error)
        .trim()
        .split("\n")
        .at(-1);
      const stage = method ? "Contour detection" : "Fourier calculation";
      let message = stage + " failed. " + detail;
      if (method && detail.startsWith("ValueError: No ")) {
        message =
          "No outline found. Lower the minimum area or try a clearer image.";
      } else if (detail.includes("unexpected keyword argument")) {
        message =
          "The Python modules are out of sync. Reload the page to update them.";
      }
      postMessage({ id, error: message });
    }
  };
  postMessage({ ready: true });
}
boot().catch((error) => {
  console.error(error);
  postMessage({ fatal: true });
});
