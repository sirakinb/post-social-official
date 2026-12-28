// How much traffic the API on AWS dev takes: more and more callers at once, until it slows or
// fails. Dev only; it reads, saves nothing and needs no sign-in.
//
//   node scripts/aws-load-test.mjs
//
// Two addresses: /healthz (the service alone) and /readyz (the service and one trip to the
// database). Both are outside the per-network limits, which would otherwise stop one machine
// at 600 calls a minute. It says how many calls the service and its database connections
// carry, not how long a heavy page takes.
import { pathToFileURL } from "node:url";

export const TARGET = "https://api-dev.postsocial.xyz";
const CALLERS = [1, 10, 25, 50, 100];
const SECONDS = 10;

export const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;

// What one step showed, and whether it was still fine (99% answered, 95% within a second).
export function summarize(samples, seconds) {
  const times = samples.map((s) => s.ms).sort((a, b) => a - b);
  const answered = samples.filter((s) => s.status === 200).length;
  const p95 = Math.round(percentile(times, 95));
  return { perSecond: Math.round(answered / seconds), p50: Math.round(percentile(times, 50)), p95, failed: samples.length - answered, fine: samples.length > 0 && answered / samples.length >= 0.99 && p95 < 1000 };
}

async function step(path, callers) {
  const samples = [];
  const started = performance.now();
  const end = started + SECONDS * 1000;
  await Promise.all(
    Array.from({ length: callers }, async () => {
      while (performance.now() < end) {
        const sent = performance.now();
        let status = 0;
        try {
          const response = await fetch(TARGET + path, { signal: AbortSignal.timeout(15_000) });
          await response.arrayBuffer();
          status = response.status;
        } catch {
          // no answer: counted as failed
        }
        samples.push({ ms: performance.now() - sent, status });
      }
    }),
  );
  return summarize(samples, (performance.now() - started) / 1000);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const path of ["/healthz", "/readyz"]) {
    for (const callers of CALLERS) {
      const r = await step(path, callers);
      console.log(`${path.padEnd(9)} ${String(callers).padStart(3)} at once  ${String(r.perSecond).padStart(5)}/s  half within ${r.p50} ms, 95% within ${r.p95} ms, ${r.failed} failed`);
      if (!r.fine) break; // it has found its limit
    }
  }
}
