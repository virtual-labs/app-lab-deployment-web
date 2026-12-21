const express = require("express");
const { requireRole } = require("../middleware/require-role");
const { listUsers, addUser, updateUser, removeUser } = require("../controllers/admin");

const router = express.Router();

// Everything here is for admins only.
router.use(requireRole("admin"));

router.route("/users").get(listUsers).post(addUser);
router.route("/users/:login").patch(updateUser).delete(removeUser);

module.exports = router;
