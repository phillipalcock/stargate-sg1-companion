// Plot timing helpers, shared by the episode pages and the downloads
// generator. The repo has no timed source data for most episodes, so
// times are GUIDE times: the episode runtime is shared out across the
// plot paragraphs in proportion to their word counts, which tracks
// story position far better than equal slices. A per-episode override
// file (src/data/timings/<CODE>.json, e.g. built from a subtitle file)
// replaces the guide times when present and drops the "guide" label.

export function fmtClock(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function computeTimings(paragraphs, runtimeMinutes, override) {
  const runtimeSec = (runtimeMinutes && runtimeMinutes > 0 ? runtimeMinutes : 43) * 60;
  const counts = paragraphs.map((p) => (String(p).match(/\S+/g) || []).length);
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  const paraStart = [];
  let acc = 0;
  paragraphs.forEach((p, i) => {
    paraStart.push((runtimeSec * acc) / total);
    acc += counts[i];
  });
  const chunks = [];
  for (let i = 0; i < paragraphs.length; i += 4) {
    const endIdx = Math.min(i + 4, paragraphs.length);
    chunks.push({
      start: paraStart[i],
      end: endIdx < paragraphs.length ? paraStart[endIdx] : runtimeSec,
    });
  }
  if (
    override &&
    Array.isArray(override.chunks) &&
    override.chunks.length === chunks.length &&
    override.chunks.every((c) => Number.isFinite(c.start) && Number.isFinite(c.end))
  ) {
    return {
      source: override.source || 'subtitles',
      estimated: false,
      chunks: override.chunks,
      paraStart: Array.isArray(override.paraStart) && override.paraStart.length === paragraphs.length
        ? override.paraStart
        : paraStart,
      paraBasis: Array.isArray(override.paraBasis) && override.paraBasis.length === paragraphs.length
        ? override.paraBasis
        : null,
    };
  }
  return { source: 'guide', estimated: true, chunks, paraStart, paraBasis: null };
}
