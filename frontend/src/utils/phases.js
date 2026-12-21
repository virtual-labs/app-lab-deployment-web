// Phases as stored ("2", "3", "3-ext", ...) and how they are shown. New phases
// need no code change: "4" shows as "Phase 4", "4-ext" as "Phase 4 Extended".

const phaseLabel = (phase) => {
  const p = String(phase || "").trim();
  if (!p) return "Phase not set";
  let m = /^(?:phase[\s-]*)?(\d+)$/i.exec(p);
  if (m) return `Phase ${m[1]}`;
  m = /^(?:phase[\s-]*)?(\d+)[\s-]*ext(?:ended)?$/i.exec(p);
  if (m) return `Phase ${m[1]} Extended`;
  return `Phase ${p}`;
};

// Order: by phase number, the plain phase before its extension, unknown last.
const phaseSortKey = (phase) => {
  const p = String(phase || "").trim();
  const m = /(\d+)/.exec(p);
  if (!p) return [Infinity, 2, ""];
  if (!m) return [Infinity - 1, 0, p.toLowerCase()];
  return [Number(m[1]), /ext/i.test(p) ? 1 : 0, p.toLowerCase()];
};

const comparePhases = (a, b) => {
  const ka = phaseSortKey(a);
  const kb = phaseSortKey(b);
  for (let i = 0; i < ka.length; i += 1) {
    if (ka[i] < kb[i]) return -1;
    if (ka[i] > kb[i]) return 1;
  }
  return 0;
};

export { phaseLabel, comparePhases };
