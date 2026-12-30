// Copies docs/user-guide.md into public/help/, so the app's Help page always
// shows the guide kept in the repository. Runs before `npm start` and
// `npm run build`; the copy is not committed (see .gitignore).
const fs = require("fs");
const path = require("path");

const from = path.join(__dirname, "..", "..", "docs", "user-guide.md");
const toDir = path.join(__dirname, "..", "public", "help");
const to = path.join(toDir, "user-guide.md");

fs.mkdirSync(toDir, { recursive: true });
if (fs.existsSync(from)) {
  fs.copyFileSync(from, to);
  console.log("Help: copied docs/user-guide.md");
} else {
  // Without the guide the Help page says it couldn't load it.
  console.warn("Help: docs/user-guide.md not found; the Help page will show a notice");
}
