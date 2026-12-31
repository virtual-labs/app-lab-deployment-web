const test = require("node:test");
const assert = require("node:assert/strict");
const { parseHostingRequestUrl } = require("../controllers/lab");
const labRouter = require("../routes/lab");

test("reads issue and comment links in the organization", () => {
  assert.deepEqual(parseHostingRequestUrl("https://github.com/virtual-labs/engineers-forum/issues/1221", "virtual-labs"), {
    owner: "virtual-labs",
    repo: "engineers-forum",
    number: 1221,
    commentId: null,
  });
  assert.deepEqual(
    parseHostingRequestUrl(" https://github.com/virtual-labs/engineers-forum/issues/1221#issuecomment-2457125830 ", "virtual-labs"),
    { owner: "virtual-labs", repo: "engineers-forum", number: 1221, commentId: 2457125830 }
  );
});

test("refuses other links", () => {
  for (const url of [
    "",
    "https://github.com/someone-else/repo/issues/1",
    "https://github.com/virtual-labs/engineers-forum/pull/5",
    "https://example.com/virtual-labs/engineers-forum/issues/1",
    "http://github.com/virtual-labs/engineers-forum/issues/1",
    "https://github.com/virtual-labs/engineers-forum/issues/1?x=1",
  ]) {
    assert.equal(parseHostingRequestUrl(url, "virtual-labs"), null, url);
  }
});

test("only Deployers and Admins can read hosting requests", () => {
  const layer = labRouter.stack.find((l) => l.route && l.route.path === "/hosting_request");
  const check = layer.route.stack[0].handle;
  const run = (role) => {
    try {
      let passed = false;
      check({ appUser: { login: "x", role } }, {}, () => {
        passed = true;
      });
      return passed;
    } catch (err) {
      return false;
    }
  };
  assert.equal(run("viewer"), false);
  assert.equal(run("reporter"), false);
  assert.equal(run("deployer"), true);
  assert.equal(run("admin"), true);
});
