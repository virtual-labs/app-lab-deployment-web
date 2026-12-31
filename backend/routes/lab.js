const express = require("express");

const router = express.Router();
const {
  getLabs,
  getLabDescriptor,
  commitDescriptor,
  addLab,
  deployLab,
  statusLab,
  addAnalytics,
  getLatestTag,
  createTag,
  getDeployedLabList,
  revertTag,
  getDeployedLabs,
  getWorkflowList,
  getDashboard,
  updateReportedDate,
  getHostingRequest,
} = require("../controllers/lab");
const { requireRole, requireAnyRole } = require("../middleware/require-role");

// Reading is open to every signed-in user (Viewer and up). Anything that
// changes a repository, starts a workflow or records a hosting needs Deployer.
const deployer = requireRole("deployer");

router.route("/").get(getLabs);
router.route("/dashboard").get(getDashboard);
// The Reported date on the Dashboard: Admins and Reporters only.
router.route("/dashboard/reported-date").patch(requireAnyRole("admin", "reporter"), updateReportedDate);
router.route("/get_descriptor").get(getLabDescriptor);
router.route("/commit_descriptor").post(deployer, commitDescriptor);
router.route("/add_lab").post(deployer, addLab);
router.route("/deploy").post(deployer, deployLab);
router.route("/status").post(deployer, statusLab);
router.route("/add_analytics").post(deployer, addAnalytics);
router.route("/create_tag").post(deployer, createTag);
router.route("/get_latest_tag").get(getLatestTag);
// Who to tag after a deployment, read from the hosting request link.
router.route("/hosting_request").get(requireRole("deployer"), getHostingRequest);
// Hosting history: a report for Admins only.
router.route("/get_deployed_lab_list").get(requireRole("admin"), getDeployedLabList);
router.route("/revert_tag").post(deployer, revertTag);
router.route("/get_deployed_labs").get(getDeployedLabs);
router.route("/get_workflow_list").get(getWorkflowList);

module.exports = router;
