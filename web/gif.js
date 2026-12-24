import { GIFEncoder } from "./vendor/gifenc.esm.js";
import { draw } from "./draw.js";

onmessage = ({ data: { model, options, seconds } }) => {
  const size = 600;
  const ctx = new OffscreenCanvas(size, size).getContext("2d", {
    willReadFrequently: true,
  });
  const gif = GIFEncoder();
  // Two ramps retain antialiasing for both white geometry and the colored trace.
  const rgb = options.color
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16));
  const palette = Array.from({ length: 256 }, (_, i) =>
    i < 128
      ? [1, 1, 1].map(() => Math.round((255 * i) / 127))
      : rgb.map((v) => Math.round((v * (i - 128)) / 127)),
  );
  const channel = rgb.indexOf(Math.max(...rgb));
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
        Math.max(r, g, b) - Math.min(r, g, b) < 18
          ? g >> 1
          : 128 +
            Math.min(
              127,
              Math.round((127 * rgba[p + channel]) / (rgb[channel] || 1)),
            );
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
