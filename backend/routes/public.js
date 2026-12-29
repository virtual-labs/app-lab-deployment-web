const express = require("express");
const { getDashboard } = require("../controllers/lab");

// Open to everyone, without signing in: only what the public Summary and
// Labs and Experiments pages show (lab, institute, domain, phase,
// experiment count, tag and dates). Nothing here changes data, and no
// person's name or GitHub account is included.
const router = express.Router();

// The same answer is kept for a minute, so many visitors cost one query.
const CACHE_MS = 60 * 1000;
let cached = null;

const cachedDashboard = async (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  if (cached && Date.now() - cached.at < CACHE_MS) return res.json(cached.body);
  // Collect getDashboard's answer instead of sending it straight away.
  let body;
  await getDashboard(req, { status: () => ({ json: (b) => (body = b) }) });
  cached = { at: Date.now(), body };
  return res.json(body);
};

router.get("/dashboard", cachedDashboard);

// For tests: forget the kept answer.
router.clearCache = () => {
  cached = null;
};

module.exports = router;
