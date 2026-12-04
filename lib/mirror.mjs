// Hedera mirror node REST client with retries and page iteration. No key needed.
export const MAINNET_MIRROR = process.env.HEDERA_MAINNET_MIRROR ?? "https://mainnet.mirrornode.hedera.com";

export async function mirrorGet(base, path, attempts = 6) {
  for (let i = 0; i < attempts; i++) {
    let res;
    try {
      res = await fetch(base + path);
    } catch (e) {
      if (i === attempts - 1) throw e;
      await sleep(500 * 2 ** i);
      continue;
    }
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (res.status !== 429 && res.status < 500) throw new Error(`${res.status} ${path}`);
    await sleep(500 * 2 ** i);
  }
  throw new Error(`retries exhausted ${path}`);
}

// Yields every item of `key` across `links.next` pages.
export async function* mirrorPages(base, path, key) {
  let next = path;
  while (next) {
    const page = await mirrorGet(base, next);
    if (!page) return;
    yield* page[key] ?? [];
    next = page.links?.next ?? null;
  }
}

export async function pool(items, concurrency, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k], k);
      }
    }),
  );
  return out;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
