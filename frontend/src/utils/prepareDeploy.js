import axios from "axios";
import { SEARCH_API } from "./config_data";

// Gets what the deploy queue needs for a lab: its latest and previous tags,
// experiment count and phase, and the workflows the signed-in user can run.
// Used by "Update a hosted lab" and "Host a new lab" before the hosting
// request details are asked for. Throws an Error with a readable message.
export async function prepareDeployItem(lab) {
  let tags;
  let deployed;
  let workflows;
  try {
    const q = encodeURIComponent(lab.repoName);
    [tags, deployed, workflows] = await Promise.all([
      axios.get(`${SEARCH_API}/get_latest_tag?repoName=${q}`),
      axios.get(`${SEARCH_API}/get_deployed_labs?repoName=${q}`),
      axios.get(`${SEARCH_API}/get_workflow_list?repoName=${q}`),
    ]);
  } catch (err) {
    throw new Error("Couldn't read the lab's tags or workflows from GitHub. Try again in a moment.");
  }
  const list = workflows.data.workflows || [];
  if (list.length === 0) throw new Error("No workflows found for this lab that your GitHub account can run.");
  return {
    ...lab,
    latestTag: tags.data.latestTag,
    prevTag: tags.data.prevTag,
    status: "-",
    conclusion: null,
    experimentCount: deployed.data.len,
    phase: deployed.data.phase,
    workflows: list,
    selectedWorkflow: list[0],
  };
}
