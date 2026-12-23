// Indian financial years run from 1 April to 31 March.
// fyStart("2026-12-23") is 2026, the year April 2026 - March 2027 starts in.

const fyStart = (isoDate) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || "");
  if (!m) return null;
  const year = Number(m[1]);
  return Number(m[2]) >= 4 ? year : year - 1;
};

const fyLabel = (start) => `April ${start} – March ${start + 1}`;

const fyShort = (start) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;

// The financial year today falls in, by the browser's clock.
const currentFyStart = (now = new Date()) =>
  now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;

export { fyStart, fyLabel, fyShort, currentFyStart };
