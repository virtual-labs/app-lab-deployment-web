const test = require("node:test");
const assert = require("node:assert/strict");

// Reports are for Admins only: the hosting history must refuse every other
// role on the server, whatever the page shows.
const labRouter = require("../routes/lab");

const firstCheck = (path) => {
  const layer = labRouter.stack.find((l) => l.route && l.route.path === path);
  assert.ok(layer, `route ${path} exists`);
  return layer.route.stack[0].handle;
};

// The check throws to refuse, and calls next() to let the request through.
const run = (check, role) => {
  try {
    let passed = false;
    check({ appUser: { login: "someone", role } }, {}, () => {
      passed = true;
    });
    return passed ? null : new Error("next() was not called");
  } catch (err) {
    return err;
  }
};

test("hosting history is for Admins only", () => {
  const check = firstCheck("/get_deployed_lab_list");
  for (const role of ["viewer", "reporter", "deployer"]) {
    const err = run(check, role);
    assert.ok(err, `${role} is refused`);
    assert.equal(err.statusCode, 403, role);
  }
  assert.equal(run(check, "admin"), null);
});
