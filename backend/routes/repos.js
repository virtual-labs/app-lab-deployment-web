const express = require("express");
const { requireRole } = require("../middleware/require-role");
const repos = require("../controllers/repos");
const labs = require("../controllers/lab-repos");

const router = express.Router();

// Creating repositories is for admins only.
router.use(requireRole("admin"));

router.get("/status", repos.getStatus);
router.get("/options", repos.getOptions);
router.get("/requests", repos.listRequests);
router.get("/limits", repos.getLimits);
router.post("/experiments/check", repos.checkExperimentList);
router.post("/experiments", repos.createExperiment);
router.post("/requests/:id/pages", repos.setupPages);
router.get("/developers/:login", repos.checkDeveloper);

// Lab repositories
router.get("/labs/options", labs.getLabOptions);
router.post("/labs/read-issue", labs.readLabIssue);
router.post("/labs/check", labs.checkLab);
router.post("/labs", labs.createLab);

module.exports = router;
