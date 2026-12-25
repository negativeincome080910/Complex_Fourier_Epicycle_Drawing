import { GIFEncoder } from "./vendor/gifenc.esm.js";
import { draw } from "./draw.js?v=studio";

onmessage = ({ data: { model, options, seconds } }) => {
  const size = 600;
  const ctx = new OffscreenCanvas(size, size).getContext("2d", {
    willReadFrequently: true,
  });
  const gif = GIFEncoder();
  // Reserve exact colors for solids and ramps for antialiased strokes.
  const rgb = (hex) =>
    hex
      .slice(1)
      .match(/../g)
      .map((v) => parseInt(v, 16));
  const bg = rgb(options.background);
  const colors = [options.color, options.pen, "#8492a5", "#93a4ba"].map(rgb);
  const palette = colors.flatMap((target) =>
    Array.from({ length: 64 }, (_, i) =>
      bg.map((c, j) => Math.round(c + ((target[j] - c) * i) / 63)),
    ),
  );
  // Cache nearest palette entries by RGB, including overlaps between strokes.
  const lookup = new Map();
  function index(r, g, b) {
    const key = (r << 16) | (g << 8) | b;
    if (lookup.has(key)) return lookup.get(key);
    let best = 0,
      distance = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const c = palette[i];
      const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
      if (d < distance) {
        best = i;
        distance = d;
      }
      if (!d) break;
    }
    lookup.set(key, best);
    return best;
  }
  const pixels = new Uint8Array(size * size);
  const frames = Math.min(300, Math.round(seconds * 24));
  for (let i = 0; i <= frames; i++) {
    draw(ctx, model, i / frames, options);
    const rgba = ctx.getImageData(0, 0, size, size).data;
    for (let j = 0; j < pixels.length; j++) {
      const p = 4 * j,
        r = rgba[p],
        g = rgba[p + 1],
        b = rgba[p + 2];
      pixels[j] =
        r === bg[0] && g === bg[1] && b === bg[2] ? 0 : index(r, g, b);
    }
    const tick = (f) => Math.round((f * seconds * 100) / frames);
    gif.writeFrame(pixels, size, size, {
      palette: i === 0 ? palette : undefined,
      delay: i === frames ? 750 : 10 * (tick(i + 1) - tick(i)),
    });
    if (i % 5 === 0) postMessage({ progress: Math.round((i * 100) / frames) });
  }
  gif.finish();
  postMessage({ blob: new Blob([gif.bytes()], { type: "image/gif" }) });
};
