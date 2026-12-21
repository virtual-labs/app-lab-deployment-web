const { ForbiddenError } = require("../errors");
const { hasRole } = require("../db/users");

const ROLE_NAMES = { viewer: "Viewer", deployer: "Deployer", admin: "Admin" };

// Use after authenticate: lets the request through only if the signed-in
// user's role is at least `needed` (viewer < deployer < admin).
const requireRole = (needed) => (req, res, next) => {
  const role = req.appUser && req.appUser.role;
  if (!hasRole(role, needed)) {
    throw new ForbiddenError(
      `This needs the ${ROLE_NAMES[needed]} role. Your role is ${ROLE_NAMES[role] || "none"}.`
    );
  }
  next();
};

module.exports = { requireRole };
