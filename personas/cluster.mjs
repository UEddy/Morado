// Deterministic k-means and the k choice for D8. No network, no model.
// k is chosen per market from the data with one rule for both markets: the elbow (largest distance to
// the chord, "kneedle") of the k-means inertia curve for k = 2..kmax, where
// kmax = min(floor(active wallets / 10), K_CEILING). The ceiling bounds compute and keeps the crowd legible.
export const K_CEILING = 100;
export const SEED = 20261204;

export function rng(seed = SEED) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// X: array of equal-length number arrays (already standardized).
export function kmeans(X, k, { seed = SEED, maxIter = 100 } = {}) {
  const n = X.length;
  const d = X[0].length;
  const data = new Float64Array(n * d);
  X.forEach((row, i) => row.forEach((v, j) => (data[i * d + j] = v)));
  const rand = rng(seed + k);
  const C = new Float64Array(k * d);
  const dist2 = (i, c) => {
    let s = 0;
    for (let j = 0; j < d; j++) {
      const z = data[i * d + j] - C[c * d + j];
      s += z * z;
    }
    return s;
  };
  // k-means++ initialisation
  const first = Math.floor(rand() * n);
  for (let j = 0; j < d; j++) C[j] = data[first * d + j];
  const best = new Float64Array(n).fill(Infinity);
  for (let c = 1; c < k; c++) {
    let total = 0;
    for (let i = 0; i < n; i++) {
      const v = dist2(i, c - 1);
      if (v < best[i]) best[i] = v;
      total += best[i];
    }
    let r = rand() * total;
    let pick = n - 1;
    for (let i = 0; i < n; i++) if ((r -= best[i]) <= 0) { pick = i; break; }
    for (let j = 0; j < d; j++) C[c * d + j] = data[pick * d + j];
  }
  const label = new Int32Array(n).fill(-1);
  let inertia = 0;
  for (let it = 0; it < maxIter; it++) {
    let changed = 0;
    inertia = 0;
    for (let i = 0; i < n; i++) {
      let bc = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const v = dist2(i, c);
        if (v < bd) (bd = v), (bc = c);
      }
      if (label[i] !== bc) (label[i] = bc), changed++;
      inertia += bd;
    }
    const sum = new Float64Array(k * d);
    const cnt = new Int32Array(k);
    for (let i = 0; i < n; i++) {
      cnt[label[i]]++;
      for (let j = 0; j < d; j++) sum[label[i] * d + j] += data[i * d + j];
    }
    for (let c = 0; c < k; c++) if (cnt[c]) for (let j = 0; j < d; j++) C[c * d + j] = sum[c * d + j] / cnt[c];
    if (!changed) break;
  }
  const centroids = Array.from({ length: k }, (_, c) => Array.from(C.slice(c * d, (c + 1) * d)));
  return { labels: Array.from(label), centroids, inertia };
}

export function standardize(X) {
  const d = X[0].length;
  const mean = Array(d).fill(0), sd = Array(d).fill(0);
  for (const r of X) r.forEach((v, j) => (mean[j] += v / X.length));
  for (const r of X) r.forEach((v, j) => (sd[j] += (v - mean[j]) ** 2 / X.length));
  sd.forEach((v, j) => (sd[j] = Math.sqrt(v) || 1));
  return { Z: X.map((r) => r.map((v, j) => (v - mean[j]) / sd[j])), mean, sd };
}

// Elbow of a decreasing curve: the point farthest below the chord from the first to the last point.
export function kneedle(ks, inertias) {
  const k0 = ks[0], k1 = ks.at(-1), y0 = inertias[0], y1 = inertias.at(-1);
  let bestK = ks[0], bestD = -Infinity;
  ks.forEach((k, i) => {
    const x = (k - k0) / (k1 - k0);
    const y = (inertias[i] - y1) / (y0 - y1);
    const dd = 1 - x - y; // distance below the chord y = 1 - x, up to a constant factor
    if (dd > bestD) (bestD = dd), (bestK = k);
  });
  return bestK;
}

export function chooseK(Z, { log = () => {} } = {}) {
  const kmax = Math.min(Math.floor(Z.length / 10), K_CEILING);
  if (kmax < 2) throw new Error(`too few active wallets (${Z.length}) for clustering`);
  const ks = [];
  const inertias = [];
  for (let k = 2; k <= kmax; k++) {
    const { inertia } = kmeans(Z, k);
    ks.push(k);
    inertias.push(inertia);
    log(`k=${k} inertia=${inertia.toFixed(1)}`);
  }
  return { k: kneedle(ks, inertias), kmax, curve: ks.map((k, i) => ({ k, inertia: inertias[i] })) };
}
