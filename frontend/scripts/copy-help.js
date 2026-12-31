// Copies the guides into public/help/, so the app's Help page always shows
// the ones kept in the repository: docs/user-guide.md (signed in) and
// docs/visitor-guide.md (not signed in). Runs before `npm start` and
// `npm run build`; the copies are not committed (see .gitignore).
const fs = require("fs");
const path = require("path");

const toDir = path.join(__dirname, "..", "public", "help");
fs.mkdirSync(toDir, { recursive: true });

for (const name of ["user-guide.md", "visitor-guide.md"]) {
  const from = path.join(__dirname, "..", "..", "docs", name);
  if (fs.existsSync(from)) {
    fs.copyFileSync(from, path.join(toDir, name));
    console.log(`Help: copied docs/${name}`);
  } else {
    // Without the guide the Help page says it couldn't load it.
    console.warn(`Help: docs/${name} not found; the Help page will show a notice`);
  }
}
