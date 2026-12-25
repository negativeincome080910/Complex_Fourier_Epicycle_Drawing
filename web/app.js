import { model, draw, line, fit } from "./draw.js?v=studio";

const $ = (id) => document.getElementById(id);
const ctx = $("view").getContext("2d");
// Keep the calculation worker and Python modules on the same release.
const release = new URL(import.meta.url).search;
let worker, preset, currentExample;
const logo = $("illinois").querySelector("img");
logo.src = "illinois.png" + release;
let cachedRows;

// Each row contains three Float64 metadata fields, Float64 Fourier triples,
// and Float32 sampled and reconstructed positions. model() mutates its input.
async function loadPreset() {
  if (!cachedRows) {
    const response = await fetch("web/presets/Illinois.bin" + release);
    if (!response.ok) throw Error("Missing Illinois preset");
    const buffer = await response.arrayBuffer();
    const [magic, n, k, count] = new Uint32Array(buffer, 0, 4);
    const coords = 2 * (n + Math.max(2048, 4 * n));
    const stride = 8 * (3 + 3 * k) + 4 * coords;
    if (
      magic !== 0x31495045 ||
      n !== 1024 ||
      k !== 64 ||
      !count ||
      buffer.byteLength !== 16 + stride * count
    )
      throw Error("Invalid Illinois preset");
    const rows = Array.from({ length: count }, (_, i) => {
      const start = 16 + i * stride;
      const [x, y, length] = new Float64Array(buffer, start, 3);
      const values = new Float64Array(3 * k + coords);
      values.set(new Float64Array(buffer, start + 24, 3 * k));
      values.set(new Float32Array(buffer, start + 24 + 24 * k, coords), 3 * k);
      const outline = new Float32Array(2 * n);
      for (let j = 0; j < outline.length; j += 2) {
        outline[j] = x + values[3 * k + j];
        outline[j + 1] = -y - values[3 * k + j + 1];
      }
      return { x, y, length, values, outline };
    });
    cachedRows = rows;
  }
  return cachedRows;
}

function usePreset() {
  const rows = preset
    .filter((_, i) => selected[i])
    .map(({ x, y, length, values }) => [x, y, length, values.slice()]);
  // The preview always uses the dimensions encoded in the preset.
  showDrawing(rows, 1024, 64);
}

let queuedEdit = null;
function runtimeControls() {
  for (const id of ["upload", "file", "method"]) $(id).disabled = !ready;
  for (const id of ["minimum", "limit", "samples", "n", "terms", "k"])
    $(id).disabled = startupError;
  $("runtime").textContent = ready
    ? ""
    : startupError
      ? "Python unavailable. Illinois playback and exports still work. Reload to retry uploads and editing."
      : queuedEdit
        ? "Your changes will apply when Python finishes loading."
        : "Loading Python for uploads and editing…";
}

function queueEdit(kind) {
  // Detection also calculates the Fourier series with the latest N and K.
  if (queuedEdit !== "detect") queuedEdit = kind;
  runtimeControls();
}

let ready = false,
  startupError = false,
  pending,
  revision = 0,
  hasContour = false,
  data,
  timer,
  exporting = false;
let time = 0,
  playing = false,
  last = 0,
  frame,
  dpr;
let duration = 12,
  loaded = false,
  outlines = [],
  selected = [];
const detection = () => ({
  method: $("method").value,
  minimum: 10000 * Number($("minimum").value),
  limit: Number($("limit").value),
});
function redetect() {
  if (!ready) return queueEdit("detect");
  const single = $("method").value === "single";
  $("filters").hidden = single;
  $("hint").textContent = {
    single: "Draws the largest outer boundary only.",
    adaptive: "Uses local contrast for unevenly lit sketches.",
    detailed: "Draws each boundary separately, largest first.",
  }[$("method").value];
  if (currentExample && !loaded) return select(currentExample);
  if (!loaded) return;
  clearTimeout(timer);
  hasContour = false;
  setPlaying(false);
  resume = true;
  data = null;
  time = 0;
  controls();
  clearPreview();
  fail("Finding contours…");
  worker.postMessage({ id: ++revision, ...detection() });
}
$("method").onchange = redetect;
for (const id of ["limit", "minimum"])
  $(id).onchange = () => {
    const field = $(id);
    field.value = Math.min(
      +field.max,
      Math.max(
        +field.min,
        id === "limit" ? Math.round(+field.value) : +field.value,
      ),
    );
    redetect();
  };
function clearPreview() {
  $("count").textContent = "";
  $("choices").replaceChildren();
  $("preview").getContext("2d").clearRect(0, 0, 96, 96);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}
function previewContours() {
  const visible = outlines.filter((_, i) => selected[i]);
  const points = new Float32Array(
    visible.reduce((sum, p) => sum + p.length, 0),
  );
  let offset = 0;
  for (const p of visible) {
    points.set(p, offset);
    offset += p.length;
  }
  function plot(context, size, color, weight) {
    const { width, height } = context.canvas;
    const { x, y, scale } = fit(points, width * size, height * size);
    context.clearRect(0, 0, width, height);
    context.save();
    context.translate(width / 2, height / 2);
    context.scale(scale, scale);
    context.translate(-x, -y);
    context.strokeStyle = color;
    context.lineWidth = weight / scale;
    for (const p of visible) {
      line(context, p);
      context.closePath();
      context.stroke();
    }
    context.restore();
  }
  plot($("preview").getContext("2d"), 0.84, "white", 2);
  plot(ctx, 0.78, "#abb5bf", 1.5 * dpr);
  $("count").textContent = visible.length + " selected";
}
function choices() {
  $("choices").replaceChildren();
  outlines.forEach((points, i) => {
    const button = document.createElement("button");
    button.title = "Contour " + (i + 1);
    button.ariaLabel = button.title;
    button.ariaPressed = "true";
    const icon = document.createElement("canvas");
    icon.width = icon.height = 44;
    const thumb = icon.getContext("2d");
    const { x, y, scale } = fit(points, 36, 36);
    thumb.translate(22, 22);
    thumb.scale(scale, scale);
    thumb.translate(-x, -y);
    line(thumb, points);
    thumb.closePath();
    thumb.strokeStyle = "white";
    thumb.lineWidth = 1.6 / scale;
    thumb.stroke();
    button.append(icon);
    button.onclick = () => {
      if (selected[i] && selected.filter(Boolean).length === 1) return;
      selected[i] = !selected[i];
      button.ariaPressed = String(selected[i]);
      time = 0;
      if (preset) {
        clearTimeout(timer);
        resume = playing;
        previewContours();
        usePreset();
      } else {
        calculate(120);
        previewContours();
      }
    };
    $("choices").append(button);
  });
}
const options = () => ({
  circles: $("circles").checked,
  vectors: $("vectors").checked,
  zoom: Number($("zoom").value),
  original: $("original").checked,
  color: $("color").value,
  background: $("background").value,
  pen: $("pen").value,
});
function fill(input) {
  input.style.setProperty(
    "--fill",
    (100 * (input.value - input.min)) / (input.max - input.min) + "%",
  );
}
function render() {
  if (data) {
    const active = draw(ctx, data, time, options(), dpr);
    const label = "Contour " + (active + 1) + " of " + data.parts.length;
    if ($("count").textContent !== label) $("count").textContent = label;
  }
  $("progress").value = time * 10000;
  fill($("progress"));
  $("percent").value = Math.round(time * 100) + "%";
}
new ResizeObserver(() => {
  const view = $("view");
  dpr = Math.min(devicePixelRatio, 2);
  view.width = view.clientWidth * dpr;
  view.height = view.clientHeight * dpr;
  render();
}).observe($("stage"));

function tick(now) {
  time = Math.min(
    1,
    time + ((now - last) * Number($("speed").value)) / (duration * 1000),
  );
  last = now;
  render();
  if (time === 1) setPlaying(false);
  else frame = requestAnimationFrame(tick);
}
function setPlaying(value) {
  cancelAnimationFrame(frame);
  playing = value;
  if (playing) {
    if (time === 1) time = 0;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  const label = playing ? "Pause" : "Play";
  $("play").ariaLabel = $("play").title = label;
  $("play").innerHTML =
    '<svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><path fill-rule="evenodd" d="' +
    (playing ? "M4 2h3v14H4zM11 2h3v14h-3z" : "M4 2v14l12-7z") +
    '"/></svg>';
}
setPlaying(false);
for (let i = 1; i <= 16; i++)
  $("speed").add(new Option(i / 4 + "×", i / 4, false, i === 4));
$("play").onclick = () => setPlaying(!playing);
$("restart").onclick = () => {
  time = 0;
  setPlaying(true);
};
$("progress").oninput = () => {
  setPlaying(false);
  time = $("progress").value / 10000;
  render();
};
const swatches = document.querySelectorAll(".palette input");
function syncColors() {
  for (const input of swatches) {
    input.previousElementSibling.value = input.value.toUpperCase();
  }
  $("stage").style.backgroundColor = $("background").value;
  render();
}
for (const input of swatches) input.oninput = syncColors;
$("reset-colors").onclick = () => {
  for (const input of swatches) input.value = input.defaultValue;
  syncColors();
};
syncColors();
for (const id of ["zoom", "original", "vectors", "circles"])
  $(id).oninput = render;
function controls() {
  for (const id of ["play", "restart", "progress", "png", "gif"])
    $(id).disabled = !data;
  if (exporting) $("gif").disabled = true;
}

function submit() {
  if (ready && pending) {
    loaded = true;
    worker.postMessage({ ...pending, ...detection() }, [pending.pixels.buffer]);
    pending = null;
  }
}
let resume = true;
function calculate(delay) {
  if (!ready) return queueEdit("compute");
  if (!hasContour) return;
  clearTimeout(timer);
  if (data) resume = playing;
  setPlaying(false);
  data = null;
  controls();
  const request = {
    id: ++revision,
    n: +$("n").value,
    k: +$("k").value,
    selected,
  };
  timer = setTimeout(async () => {
    if (preset) {
      // The worker has never seen this preset. Reuse its normal detection path.
      const pixels = await examplePixels(request.id);
      if (!pixels) return;
      Object.assign(request, pixels, {
        initialize: detection(),
      });
      preset = null;
      loaded = true;
    }
    worker.postMessage(request, request.pixels ? [request.pixels.buffer] : []);
  }, delay);
}
function fail(message) {
  $("status").textContent = message;
}
function unavailable() {
  ready = false;
  startupError = true;
  runtimeControls();
  if (pending) fail("Could not load Illinois or Python. Reload to retry.");
}
function startWorker() {
  try {
    worker = new Worker("web/compute.js" + release);
    worker.onerror = unavailable;
    worker.onmessage = handleWorker;
  } catch (error) {
    console.error(error);
    unavailable();
  }
}
function handleWorker({ data: result }) {
  if (result.fatal) return unavailable();
  if (result.ready) {
    ready = true;
    runtimeControls();
    const edit = queuedEdit;
    queuedEdit = null;
    if (pending) submit();
    else if (edit === "detect") redetect();
    else if (edit === "compute" && hasContour) calculate(0);
    return;
  }
  if (result.id !== revision) return;
  if (result.error) return fail(result.error);
  if (result.preview) {
    outlines = result.values;
    selected = outlines.map(() => true);
    hasContour = true;
    choices();
    previewContours();
    fail("");
    return calculate(450);
  }
  showDrawing(result.values);
}
function showDrawing(rows, n = +$("n").value, k = +$("k").value) {
  data = model(rows, n, k);
  duration = 12 + 1.5 * (data.parts.length - 1);
  fail("");
  controls();
  render();
  setPlaying(resume);
}
for (const [slider, number] of [
  ["n", "samples"],
  ["k", "terms"],
]) {
  const range = $(slider),
    field = $(number);
  fill(range);
  field.onchange = () => {
    range.value = field.value || range.value;
    range.oninput();
  };
  range.oninput = () => {
    field.value = range.value;
    fill(range);
    if (slider === "n") {
      $("terms").max = $("k").max = range.value;
      $("terms").value = $("k").value;
      fill($("k"));
    }
    calculate(100);
  };
}

async function examplePixels(id) {
  try {
    await logo.decode();
    if (id !== revision) return;
    const canvas = document.createElement("canvas");
    const width = (canvas.width = logo.naturalWidth);
    const height = (canvas.height = logo.naturalHeight);
    const context = canvas.getContext("2d");
    context.drawImage(logo, 0, 0);
    return {
      pixels: context.getImageData(0, 0, width, height).data,
      width,
      height,
    };
  } catch {
    if (id === revision) fail("Could not read illinois.png. Reload to retry.");
  }
}

async function select(source) {
  const example = typeof source === "string";
  if (!example && !ready) return;
  currentExample = example ? source : null;
  preset = null;
  const id = ++revision;
  clearTimeout(timer);
  pending = data = null;
  loaded = false;
  clearPreview();
  hasContour = false;
  setPlaying(false);
  resume = true;
  time = 0;
  controls();
  render();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  $("preview").getContext("2d").clearRect(0, 0, 96, 96);
  fail(example ? "Loading " + source + "…" : "Finding contour…");
  $("name").textContent = example ? source : source.name;
  $("illinois").hidden = example;
  if (example) {
    const { method, minimum, limit } = detection();
    if (
      method === "detailed" &&
      minimum === 200 &&
      limit === 16 &&
      +$("n").value === 1024 &&
      +$("k").value === 64
    ) {
      try {
        const rows = await loadPreset();
        if (id !== revision) return;
        if (ready && (+$("n").value !== 1024 || +$("k").value !== 64))
          return select(source);
        preset = rows;
        outlines = rows.map((row) => row.outline);
        selected = rows.map(() => true);
        hasContour = true;
        choices();
        previewContours();
        return usePreset();
      } catch (error) {
        console.error(error);
        if (id !== revision) return;
      }
    }
    if (startupError) return fail("Could not load Illinois. Reload to retry.");
    const pixels = await examplePixels(id);
    if (!pixels) return;
    pending = { id, ...pixels };
    fail(ready ? "Finding contours…" : "Loading Python for this example…");
    return submit();
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  try {
    if (!["image/png", "image/jpeg", "image/webp"].includes(source.type))
      throw Error();
    const bitmap = await createImageBitmap(source);
    if (id !== revision) {
      bitmap.close();
      return;
    }
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const { width, height } = canvas;
    const pixels = context.getImageData(0, 0, width, height).data;
    if (ready) fail("Finding contour…");
    pending = { id, width, height, pixels };
    submit();
  } catch {
    if (id === revision)
      fail("Cannot read this file. Choose a valid PNG, JPEG or WebP.");
  }
}
$("illinois").onclick = () => select("Illinois");
$("upload").onclick = () => $("file").click();
$("file").onchange = (event) => {
  const file = event.target.files[0];
  if (file) select(file);
  event.target.value = "";
};
window.ondragover = (e) => {
  e.preventDefault();
  document.body.classList.add("drag");
};
window.ondragleave = () => document.body.classList.remove("drag");
window.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove("drag");
  if (e.dataTransfer.files.length) select(e.dataTransfer.files[0]);
};
runtimeControls();
select("Illinois");
startWorker();

function download(blob, ext) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "fourier-epicycles." + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
$("png").onclick = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1800;
  draw(
    canvas.getContext("2d"),
    data,
    1,
    { color: $("color").value, background: $("background").value, still: true },
    3,
  );
  canvas.toBlob((blob) => download(blob, "png"));
};
$("gif").onclick = () => {
  const encoder = new Worker("web/gif.js" + release, { type: "module" });
  exporting = true;
  controls();
  $("gif").textContent = "0%";
  function finish() {
    encoder.terminate();
    exporting = false;
    $("gif").textContent = "Export GIF";
    controls();
  }
  encoder.onerror = () => {
    finish();
    alert("GIF export failed. Try a browser with OffscreenCanvas support.");
  };
  encoder.onmessage = ({ data: result }) => {
    if (result.blob) {
      download(result.blob, "gif");
      finish();
    } else $("gif").textContent = result.progress + "%";
  };
  encoder.postMessage({
    model: data,
    options: options(),
    seconds: duration / Number($("speed").value),
  });
};
