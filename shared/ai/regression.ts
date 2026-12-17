// Small statistics used by the insights engine: ordinary least squares and helpers.

export interface Fit {
  slope: number;
  intercept: number;
  /** Coefficient of determination, 0..1 (how well the line explains the points). */
  r2: number;
  n: number;
}

/** Least-squares line y = slope * x + intercept. Needs 2+ points with different x. */
export function linearFit(xs: number[], ys: number[]): Fit | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  return { slope, intercept, r2, n };
}

export const predict = (f: Fit, x: number) => f.slope * x + f.intercept;
export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Exponentially weighted mean: later values count more (alpha = weight of the newest). */
export function ewma(values: number[], alpha = 0.4): number {
  if (!values.length) return 0;
  let m = values[0];
  for (let i = 1; i < values.length; i++) m = alpha * values[i] + (1 - alpha) * m;
  return m;
}
