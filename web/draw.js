export function fit(points, width, height) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    left = Math.min(left, points[i]);
    right = Math.max(right, points[i]);
    top = Math.min(top, points[i + 1]);
    bottom = Math.max(bottom, points[i + 1]);
  }
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    scale: Math.min(width / (right - left), height / (bottom - top)),
  };
}

export function line(ctx, points, count = points.length / 2) {
  ctx.beginPath();
  for (let i = 0; i < count; i++) ctx.lineTo(points[2 * i], points[2 * i + 1]);
}

function curve(values, n, k) {
  const terms = values.subarray(0, 3 * k);
  const samples = values.subarray(3 * k, 3 * k + 2 * n);
  const path = values.subarray(3 * k + 2 * n);
  return { terms, samples, path, chain: new Float64Array(2 * (k + 1)) };
}

export function model(rows, n, k) {
  const parts = rows.map(([x, y, length, values]) => ({
    ...curve(values, n, k),
    x,
    y,
    length,
  }));
  // Use a shared coordinate frame, preserving the single-outline origin.
  let x0 = parts[0].x,
    y0 = parts[0].y;
  if (parts.length > 1) {
    let l = Infinity,
      r = -Infinity,
      t = Infinity,
      b = -Infinity;
    for (const { samples, x, y } of parts) {
      for (let i = 0; i < samples.length; i += 2) {
        l = Math.min(l, x + samples[i]);
        r = Math.max(r, x + samples[i]);
        t = Math.min(t, y + samples[i + 1]);
        b = Math.max(b, y + samples[i + 1]);
      }
    }
    x0 = (l + r) / 2;
    y0 = (t + b) / 2;
  }
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  let radius = 0,
    end = 0;
  for (const p of parts) {
    p.x -= x0;
    p.y -= y0;
    p.chain[0] = p.x;
    p.chain[1] = p.y;
    for (const points of [p.samples, p.path]) {
      for (let i = 0; i < points.length; i += 2) {
        points[i] += p.x;
        points[i + 1] += p.y;
        radius = Math.max(radius, Math.abs(points[i]), Math.abs(points[i + 1]));
      }
    }
    // Reserve some time for small features even beside a long outline.
    p.start = end;
    end += (0.75 * p.length) / total + 0.25 / parts.length;
    p.end = end;
  }
  parts.at(-1).end = 1;
  return { parts, radius };
}

// Cache closed paths separately in each rendering context (including GIFs).
const paths = new WeakMap();
function closed(points) {
  if (!paths.has(points)) {
    const shape = new Path2D();
    for (let i = 0; i < points.length; i += 2)
      shape.lineTo(points[i], points[i + 1]);
    shape.closePath();
    paths.set(points, shape);
  }
  return paths.get(points);
}

export function draw(ctx, data, progress, options, dpr = 1) {
  const { parts, radius } = data;
  const active = parts.findIndex((p) => progress < p.end || p.end === 1);
  const { terms, chain, start, end } = parts[active];
  const time = (progress - start) / (end - start);
  const { width, height } = ctx.canvas;
  ctx.fillStyle = options.background;
  ctx.fillRect(0, 0, width, height);

  // Compute each endpoint once, even when both views are visible.
  for (let i = 0, j = 0; i < terms.length; i += 3, j += 2) {
    const angle = 2 * Math.PI * terms[i + 2] * time;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    chain[j + 2] = chain[j] + terms[i] * cos - terms[i + 1] * sin;
    chain[j + 3] = chain[j + 1] + terms[i] * sin + terms[i + 1] * cos;
  }

  const zoom = options.zoom;
  const stacked = width < 1.1 * height;
  const gap = 12 * dpr;
  const w = stacked ? Math.min(width - 2 * gap, height * 0.53) : width * 0.4;
  const h = Math.min(w * 0.65, height * 0.6);
  const left = stacked ? (width - w) / 2 : gap;
  const top = stacked ? gap : (height - h) / 2;
  const offsetX = zoom && !stacked ? w + 2 * gap : 0;
  const offsetY = zoom && stacked ? h + 2 * gap : 0;
  const cx = (width + offsetX) / 2,
    cy = (height + offsetY) / 2;
  const scale = (0.41 * Math.min(width - offsetX, height - offsetY)) / radius;
  const paint = (x, y, s) => {
    ctx.save();
    ctx.translate(x, y);
    paintScene(ctx, parts, active, time, options, dpr, s);
    ctx.restore();
  };
  paint(cx, cy, scale);
  if (!zoom) return active;

  const x = chain.at(-2) * scale,
    y = -chain.at(-1) * scale;
  ctx.save();
  ctx.strokeStyle = "#93a4ba";
  ctx.lineWidth = dpr;
  ctx.strokeRect(
    cx + x - w / (2 * zoom),
    cy + y - h / (2 * zoom),
    w / zoom,
    h / zoom,
  );
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.clip();
  ctx.fillRect(left, top, w, h);
  // Redraw at the new scale so even subpixel epicycles become sharp.
  paint(left + w / 2 - x * zoom, top + h / 2 - y * zoom, scale * zoom);
  ctx.lineWidth = 3 * dpr;
  ctx.strokeRect(left, top, w, h);
  ctx.restore();
  return active;
}

function paintScene(ctx, parts, active, time, options, dpr, scale) {
  const { path, chain } = parts[active];
  ctx.scale(scale, -scale);
  const px = dpr / scale;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (options.original) {
    ctx.strokeStyle = "#8492a5";
    ctx.lineWidth = px;
    for (const p of parts) ctx.stroke(closed(p.samples));
  }
  ctx.strokeStyle = options.color;
  ctx.lineWidth = 2.4 * px;
  for (let i = 0; i < active; i++) ctx.stroke(closed(parts[i].path));
  const vectors = new Path2D();
  ctx.beginPath();
  for (let i = 0; i < chain.length - 2; i += 2) {
    const x = chain[i],
      y = chain[i + 1];
    const dx = chain[i + 2] - x,
      dy = chain[i + 3] - y;
    const r = Math.hypot(dx, dy);
    if (options.circles && r > px) {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 2 * Math.PI);
    }
    if (options.vectors && r > 0.25 * px) {
      vectors.moveTo(x, y);
      vectors.lineTo(x + dx, y + dy);
      if (r > 8 * px) {
        const h = Math.min(0.32, (7 * px) / r);
        for (const side of [-0.46, 0.46]) {
          vectors.moveTo(x + dx, y + dy);
          vectors.lineTo(
            x + dx - h * (dx + side * dy),
            y + dy - h * (dy - side * dx),
          );
        }
      }
    }
  }
  const x = chain.at(-2),
    y = chain.at(-1);
  ctx.strokeStyle = "#96a6bd99";
  ctx.lineWidth = px;
  ctx.stroke();
  ctx.strokeStyle = options.pen;
  ctx.lineWidth = 1.25 * px;
  ctx.stroke(vectors);
  line(
    ctx,
    path,
    Math.min(path.length / 2, 1 + Math.floor((time * path.length) / 2)),
  );
  ctx.lineTo(x, y);
  ctx.lineWidth = 2.4 * px;
  ctx.strokeStyle = options.color;
  ctx.stroke();
  if (options.still) return;
  ctx.beginPath();
  ctx.arc(x, y, 3.5 * px, 0, 2 * Math.PI);
  ctx.fillStyle = options.pen;
  ctx.fill();
}
