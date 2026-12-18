const test = require("node:test");
const assert = require("node:assert/strict");
const { createAuthenticate, readToken } = require("../middleware/authenticate");

const makeReq = ({ header, query = {}, body = {} } = {}) => ({
  get: (name) => (name.toLowerCase() === "authorization" ? header : undefined),
  query,
  body,
});

const okUser = async () => ({ login: "Deployer1", id: 1 });

test("reads the token from the Authorization header first", () => {
  const req = makeReq({ header: "Bearer abc", query: { access_token: "q" } });
  assert.equal(readToken(req), "abc");
});

test("falls back to access_token in the query, then the body", () => {
  assert.equal(readToken(makeReq({ query: { access_token: "q" } })), "q");
  assert.equal(readToken(makeReq({ body: { access_token: "b" } })), "b");
});

test("rejects a request with no token", async () => {
  const auth = createAuthenticate({ lookupUser: okUser, allowedUsers: () => [] });
  await assert.rejects(auth(makeReq(), {}, () => {}), { statusCode: 401 });
});

test("rejects the literal string 'undefined' stored by the old frontend", async () => {
  const auth = createAuthenticate({ lookupUser: okUser, allowedUsers: () => [] });
  await assert.rejects(
    auth(makeReq({ header: "Bearer undefined" }), {}, () => {}),
    { statusCode: 401 }
  );
});

test("accepts a valid token and passes it on to the controllers", async () => {
  const auth = createAuthenticate({ lookupUser: okUser, allowedUsers: () => [] });
  const req = makeReq({ header: "Bearer good" });
  let called = false;
  await auth(req, {}, () => {
    called = true;
  });
  assert.ok(called);
  assert.equal(req.githubUser.login, "Deployer1");
  assert.equal(req.query.access_token, "good");
  assert.equal(req.body.access_token, "good");
});

test("blocks a GitHub user who is not on the allow-list", async () => {
  const auth = createAuthenticate({
    lookupUser: okUser,
    allowedUsers: () => ["someone-else"],
  });
  await assert.rejects(
    auth(makeReq({ header: "Bearer good" }), {}, () => {}),
    { statusCode: 403 }
  );
});

test("allow-list matching ignores letter case", async () => {
  const auth = createAuthenticate({
    lookupUser: okUser,
    allowedUsers: () => ["deployer1"],
  });
  let called = false;
  await auth(makeReq({ header: "Bearer good" }), {}, () => {
    called = true;
  });
  assert.ok(called);
});

test("turns a token GitHub rejects into a 401", async () => {
  const auth = createAuthenticate({
    lookupUser: async () => {
      const error = new Error("Bad credentials");
      error.status = 401;
      throw error;
    },
    allowedUsers: () => [],
  });
  await assert.rejects(
    auth(makeReq({ header: "Bearer expired" }), {}, () => {}),
    { statusCode: 401 }
  );
});

test("asks GitHub only once while the cached check is fresh", async () => {
  let calls = 0;
  let clock = 0;
  const auth = createAuthenticate({
    lookupUser: async () => {
      calls += 1;
      return { login: "Deployer1", id: 1 };
    },
    allowedUsers: () => [],
    now: () => clock,
  });
  await auth(makeReq({ header: "Bearer good" }), {}, () => {});
  await auth(makeReq({ header: "Bearer good" }), {}, () => {});
  assert.equal(calls, 1);
  clock = 10 * 60 * 1000;
  await auth(makeReq({ header: "Bearer good" }), {}, () => {});
  assert.equal(calls, 2);
});
