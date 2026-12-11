export type ChartPoint = [number, number];

// monotone cubic (Fritsch-Butland) so the curve never overshoots a data point
export function monotonePath(points: ChartPoint[]): string {
  const count = points.length;
  if (count === 0) return "";
  const [x0, y0] = points[0];
  if (count === 1) return `M${x0},${y0}`;
  if (count === 2) return `M${x0},${y0}L${points[1][0]},${points[1][1]}`;

  const dx: number[] = [];
  const slopes: number[] = [];
  for (let i = 0; i < count - 1; i++) {
    dx[i] = points[i + 1][0] - points[i][0];
    slopes[i] = dx[i] === 0 ? 0 : (points[i + 1][1] - points[i][1]) / dx[i];
  }

  const tangents: number[] = new Array(count);
  tangents[0] = slopes[0];
  tangents[count - 1] = slopes[count - 2];
  for (let i = 1; i < count - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
      continue;
    }
    const w1 = 2 * dx[i] + dx[i - 1];
    const w2 = dx[i] + 2 * dx[i - 1];
    tangents[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
  }

  let path = `M${x0},${y0}`;
  for (let i = 0; i < count - 1; i++) {
    const [xa, ya] = points[i];
    const [xb, yb] = points[i + 1];
    const third = dx[i] / 3;
    path += `C${xa + third},${ya + tangents[i] * third},${xb - third},${yb - tangents[i + 1] * third},${xb},${yb}`;
  }
  return path;
}

export function areaPath(points: ChartPoint[], baseline: number): string {
  if (points.length === 0) return "";
  const first = points[0];
  const last = points[points.length - 1];
  return `${monotonePath(points)}L${last[0]},${baseline}L${first[0]},${baseline}Z`;
}

export function roundedTopBar(
  x: number,
  top: number,
  width: number,
  baseline: number,
): string {
  const height = baseline - top;
  if (height <= 0) return "";
  const radius = Math.min(4, width / 2, height);
  return [
    `M${x},${baseline}`,
    `L${x},${top + radius}`,
    `Q${x},${top} ${x + radius},${top}`,
    `L${x + width - radius},${top}`,
    `Q${x + width},${top} ${x + width},${top + radius}`,
    `L${x + width},${baseline}`,
    "Z",
  ].join("");
}
