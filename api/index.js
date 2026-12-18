// Vercel function: every /api, /auth and /healthz request is routed here
// (see vercel.json) and handled by the same Express app used locally.
module.exports = require("../backend/app");
