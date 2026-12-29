import { createContext, useContext, useEffect, useState } from "react";
import ini from "ini";

const DEFAULT_SECTION = {
  accessibility: "public",
  document: "Page title",
  heading: "Section Heading",
  text: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Suspendisse varius enim in eros elementum tristique. Duis cursus, mi quis viverra ornare, eros dolor interdum nulla, ut commodo diam libero vitae erat. Aenean faucibus nibh et justo cursus id rutrum lorem imperdiet. Nunc ut sem vitae risus tristique posuere.",
  type: "link",
  url: "#",
  base_url: "#",
  search_query: "",
};

const DEFAULT_QUERY = {
  search_query: "",
  limit: 10,
  thresh: 0.15,
  doc_filter: "Any",
  src_filter: "Any",
  acc_filter: "Any",
  page_title_filter: "",
};

const tableStyle = {
  headRow: {
    style: {
      border: "none",
      backgroundColor: "#F5F5F5",
    },
  },
  headCells: {
    style: {
      color: "#202124",
      fontSize: "16px",
      whiteSpace: "unset",
      textOverflow: "unset",
      textAlign: "center",
    },
  },
  // Every cell centred, including text that wraps onto several lines.
  cells: {
    style: {
      textAlign: "center",
      "& div": { textAlign: "center" },
    },
  },
  rows: {
    highlightOnHoverStyle: {
      backgroundColor: "#F7F8FB",
      borderBottomColor: "#FFFFFF",
      borderRadius: "25px",
      outline: "1px solid #FFFFFF",
      whiteSpace: "unset",
      textOverflow: "unset",
    },
  },
  pagination: {
    style: {
      border: "none",
    },
  },
};

const PRODUCTION_API_URL = "https://lab-deployment-414310.as.r.appspot.com";
const LOCAL_API_URL = "http://localhost:5005";

// REACT_APP_API_BASE_URL points a build at any backend. "/" means the API is
// on the same domain as the site (the Vercel setup), so calls use relative
// paths such as /api/lab.
const configuredBase = process.env.REACT_APP_API_BASE_URL;
const BASE_URL = (
  configuredBase !== undefined && configuredBase !== ""
    ? configuredBase
    : process.env.REACT_APP_FRONTEND_ENV === "production"
    ? PRODUCTION_API_URL
    : LOCAL_API_URL
).replace(/\/+$/, "");

function getAccessToken() {
  const token = localStorage.getItem("accessToken");
  if (!token || token === "undefined" || token === "null") return null;
  return token;
}

// Headers for fetch() calls to the API; axios calls get them automatically.
function authHeaders() {
  const token = getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const SEARCH_API = BASE_URL + "/api/lab";
const AUTH_API = BASE_URL + "/auth/github/access_token";
const USER_API = BASE_URL + "/api/user";
const ADMIN_API = BASE_URL + "/api/admin";
const REPOS_API = BASE_URL + "/api/repos";
const LOGIN_API = BASE_URL + "/auth/github";
// The public Dashboard data, open without signing in.
const PUBLIC_API = BASE_URL + "/api/public";

function useDescriptorSource() {
  const [descriptor, setDescriptor] = useState({});

  useEffect(() => {
    fetch(
      "https://raw.githubusercontent.com/virtual-labs/ph3-lab-mgmt/master/validation/schemas/labDescSchema.json"
    )
      .then((response) => response.json())
      .then((data) => {
        console.log("descriptorSchema:", data);
        setDescriptor(data);
      });
  }, []);

  return descriptor;
}

function useWorkflowConfigSource() {
  const [workflowName, setWorflowName] = useState({});

  useEffect(() => {
    fetch(
      "https://raw.githubusercontent.com/virtual-labs/app-lab-deployment-web/dev/config/workflow.cfg"
    )
      .then((response) => response.text())
      .then((data) => {
        const parsedConfig = ini.parse(data).workflow;
        console.log("workflowList:", parsedConfig);
        setWorflowName(parsedConfig);
      });
  }, []);

  return workflowName;
}

const GithubConfigContext = createContext();

function useConfig() {
  return useContext(GithubConfigContext);
}

function DescriptorTemplateProvider({ children }) {
  return (
    <GithubConfigContext.Provider
      value={{
        descriptor: useDescriptorSource(),
        workflowConfig: useWorkflowConfigSource(),
      }}
    >
      {children}
    </GithubConfigContext.Provider>
  );
}

function validateDate(dateString) {
  const dateRegex = /^(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])\/\d{4}$/;

  if (!dateRegex.test(dateString)) {
    return "Invalid date format. Please use mm/dd/yyyy.";
  }

  const parts = dateString.split("/");
  const month = parseInt(parts[0], 10);
  const day = parseInt(parts[1], 10);
  const year = parseInt(parts[2], 10);

  const isValidDate =
    !isNaN(year) &&
    !isNaN(month) &&
    !isNaN(day) &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= 31;

  if (!isValidDate) {
    return "Invalid date. Please enter a valid hosting request date.";
  }

  return null;
}

// Returns an error message, or null when the URL is fine. Uses the browser's
// own URL parser: the old regular expression froze the page on links with a
// "#" (such as a GitHub comment link) because of runaway backtracking.
function validateURL(url) {
  const text = (url || "").trim();
  const invalid = "Invalid URL. Please enter a valid URL.";
  if (!text || /\s/.test(text)) return invalid;
  let parsed;
  try {
    parsed = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch (e) {
    return invalid;
  }
  if (!/^https?:$/.test(parsed.protocol)) return invalid;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(parsed.hostname)) return invalid;
  return null;
}

function capitalizeFirstLetter(str) {
  str = str.split("-").join(" ");
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export {
  BASE_URL,
  getAccessToken,
  authHeaders,
  DEFAULT_SECTION,
  DEFAULT_QUERY,
  SEARCH_API,
  DescriptorTemplateProvider,
  useConfig,
  AUTH_API,
  USER_API,
  ADMIN_API,
  REPOS_API,
  LOGIN_API,
  PUBLIC_API,
  validateDate,
  validateURL,
  tableStyle,
  capitalizeFirstLetter,
};
