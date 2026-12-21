const test = require("node:test");
const assert = require("node:assert/strict");
const { requireRole } = require("../middleware/require-role");
const { hasRole, isGithubLogin } = require("../db/users");

const run = (role, needed) => {
  let passed = false;
  requireRole(needed)({ appUser: role ? { login: "x", role } : undefined }, {}, () => {
    passed = true;
  });
  return passed;
};

test("roles rank viewer < deployer < admin", () => {
  assert.equal(hasRole("viewer", "viewer"), true);
  assert.equal(hasRole("viewer", "deployer"), false);
  assert.equal(hasRole("deployer", "deployer"), true);
  assert.equal(hasRole("deployer", "admin"), false);
  assert.equal(hasRole("admin", "deployer"), true);
  assert.equal(hasRole(undefined, "viewer"), false);
  assert.equal(hasRole("owner", "viewer"), false);
});

test("lets a high enough role through and refuses a lower one with 403", () => {
  assert.equal(run("deployer", "deployer"), true);
  assert.equal(run("admin", "deployer"), true);
  assert.throws(() => run("viewer", "deployer"), { statusCode: 403, message: /Deployer role/ });
  assert.throws(() => run("deployer", "admin"), { statusCode: 403 });
  assert.throws(() => run(null, "viewer"), { statusCode: 403 });
});

test("accepts real GitHub user names only", () => {
  for (const ok of ["ravikiran2020", "a", "vlab-iitr", "SOLVE-NITK"]) assert.equal(isGithubLogin(ok), true, ok);
  for (const bad of ["", "-x", "x-", "a--b", "a b", "a_b", "x".repeat(40), "../etc"]) assert.equal(isGithubLogin(bad), false, bad);
});
