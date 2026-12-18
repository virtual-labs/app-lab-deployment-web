// Local development and App Engine: start a long-running server.
// On Vercel, api/index.js uses app.js directly and this file is not used.
const app = require("./app");
const { allowedOrigins } = require("./app");
const { parseList } = require("./middleware/authenticate");

const port = process.env.PORT || 5005;

app.listen(port, () => {
  console.log(`Server is listening on port ${port}...`);
  console.log(`Allowed origins: ${allowedOrigins.join(", ")}`);
  if (parseList(process.env.ALLOWED_GITHUB_USERS).length === 0) {
    console.warn("ALLOWED_GITHUB_USERS is not set: any GitHub user can sign in.");
  }
});
