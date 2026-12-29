require("dotenv").config();
require("express-async-errors");

const cors = require("cors");
const express = require("express");
const app = express();

// Vercel and App Engine sit behind a proxy; trust it for the client address.
app.set("trust proxy", 1);
const axios = require("axios");

const passport = require("passport");
const GitHubStrategy = require("passport-github2").Strategy;

// routers
const labRouter = require("./routes/lab");
const userRouter = require("./routes/user");
const adminRouter = require("./routes/admin");
const reposRouter = require("./routes/repos");
const publicRouter = require("./routes/public");

// error handler
const notFoundMiddleware = require("./middleware/not-found");
const errorHandlerMiddleware = require("./middleware/error-handler");
const { authenticate } = require("./middleware/authenticate");
const { query } = require("./db/pool");

// Only the frontend's own address may call the API from a browser.
// Set ALLOWED_ORIGINS in .env, comma-separated, without a trailing slash.
const allowedOrigins = (
  process.env.ALLOWED_ORIGINS || "http://localhost:3000"
)
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header (curl, server-to-server) carry no
      // browser cookies; they still need a valid GitHub token for /api routes.
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
  })
);
app.use(express.json());

app.get("/", (req, res) => {
  res.send("<h1>Lab deployment API v1.0.0..</h1>");
});

app.get("/healthz", async (req, res) => {
  try {
    await query("select 1");
    res.json({ status: "ok", database: "ok" });
  } catch (error) {
    console.error("Health check: database unreachable:", error.message);
    res.status(503).json({ status: "error", database: "unreachable" });
  }
});

const getGitHubAccessToken = async (code, client_id, client_secret) => {
  try {
    const response = await axios.post(
      "https://github.com/login/oauth/access_token",
      {
        client_id,
        client_secret,
        code,
      },
      {
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
      }
    );

    const accessToken = response.data.access_token;
    return accessToken;
  } catch (error) {
    console.error(
      "Error getting GitHub access token:",
      error.response?.data || error.message
    );
    throw new Error("Unable to obtain GitHub access token");
  }
};

passport.use(
  new GitHubStrategy(
    {
      clientID: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
      scope: ["user", "repo", "workflow"],
    },
    (accessToken, refreshToken, profile, done) => {
      // console.log("accessToken:", profile);
      return done(null, profile);
    }
  )
);

app.use(passport.initialize());

app.get("/auth/github", passport.authenticate("github"));

app.post("/auth/github/access_token", (req, res) => {
  const { code } = req.body;
  (async () => {
    try {
      const accessToken = await getGitHubAccessToken(
        code,
        process.env.GITHUB_CLIENT_ID,
        process.env.GITHUB_CLIENT_SECRET
      );
      return res.json({ access_token: accessToken });
    } catch (error) {
      console.error("Error:", error.message);
      // console.log(error);
      return res.status(500).json({ error: error.message });
    }
  })();
});

// routes: every /api call needs a signed-in GitHub user
// The public Dashboard data: the only API open without signing in.
app.use("/api/public", publicRouter);
app.use("/api/lab", authenticate, labRouter);
app.use("/api/user", authenticate, userRouter);
app.use("/api/admin", authenticate, adminRouter);
app.use("/api/repos", authenticate, reposRouter);

app.use(notFoundMiddleware);
app.use(errorHandlerMiddleware);

module.exports = app;
module.exports.allowedOrigins = allowedOrigins;
