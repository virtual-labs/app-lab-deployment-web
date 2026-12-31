import { useState } from "react";
import "./css/index.css";
import "./css/App.css";
import "./css/theme.css";
import { DEFAULT_SECTION } from "./utils/config_data";
import { NavBar, SearchBox, ResultViewBox } from "./components";
import { useEffect } from "react";
import {
  SEARCH_API,
  DescriptorTemplateProvider,
  authHeaders,
} from "./utils/config_data";
import { LabListProvider } from "./utils/useLabList";
import { SearchListProvider } from "./utils/useSearchList";
import HostNewLabPage from "./components/hosting/HostNewLabPage";
import HelpPage from "./components/HelpPage";
import DeployMessages from "./components/hosting/DeployMessages";
import DeployTable from "./components/DeployTable";
import { useDeployLabList } from "./utils/useLabList";
import { USER_API } from "./utils/config_data";
import AnalyticsTable from "./components/AnalyticsTable";
import { useParams, useNavigate } from "react-router-dom";
import ExperimentTable from "./components/ExperimentTable";
import UsersPage from "./components/UsersPage";
import CreateRepoPage from "./components/repos/CreateRepoPage";
import DashboardPage from "./components/dashboard/DashboardPage";
import { NO_FILTERS } from "./components/dashboard/DashboardFilters";
import { CurrentUserProvider } from "./utils/useCurrentUser";

// publicView: not signed in. Only Summary and Labs and Experiments, read-only,
// with a Sign in button in the top bar.
function Main({ publicView = false }) {
  const [present, setPresent] = useState(DEFAULT_SECTION);
  const [jsonData, setJsonData] = useState({});
  const [loading, setLoading] = useState(false);
  const [userInfo, setUserInfo] = useState({});
  // The page shown: one of the keys in PAGE_ROLES below.
  const [page, setPage] = useState("summary");
  // Filters shared by the Dashboard and Labs and Experiments pages.
  const [dashFilters, setDashFilters] = useState(NO_FILTERS);
  // The dashboard filters show in the left menu: the menu gives this slot,
  // and DashboardPage draws the filters into it.
  const [filterSlot, setFilterSlot] = useState(null);
  // The Summary's open tab, kept while moving between pages.
  const [summaryTab, setSummaryTab] = useState("fy");
  const openLabsPage = () => setPage("labs");
  const [accessError, setAccessError] = useState("");

  const { labname } = useParams();
  const navigate = useNavigate();

  // Back from a lab's experiments to Labs and Experiments, with the filters
  // still set.
  const backToLabs = () => {
    navigate("/dashboard");
    setPage("labs");
  };

  const viewExpInfo = labname !== undefined;

  useEffect(() => {
    const url =
      SEARCH_API +
      "/get_descriptor?reponame=" +
      present.repoName;
    async function fetchData() {
      const config = {
        method: "GET",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...authHeaders(),
        },
      };
      setLoading(true);
      let response = await fetch(url, config);
      if (!response.ok) {
        response = await response.json();
        alert("Error fetching descriptor file : " + response.msg);
        setLoading(false);
        return;
      }
      response = await response.json();
      setJsonData(response);
      setLoading(false);
    }
    if (!publicView && present.descriptorLink) fetchData();
  }, [present, publicView]);

  useEffect(() => {
    async function fetchData() {
      const config = {
        method: "GET",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...authHeaders(),
        },
      };
      let response = await fetch(
        USER_API,
        config
      );
      if (response.status === 401) {
        // Sign-in missing or expired: back to the public view.
        localStorage.removeItem("accessToken");
        window.location.href = "/";
        return;
      }
      if (response.status === 403) {
        // Signed in to GitHub, but not on the app's user list.
        const body = await response.json().catch(() => ({}));
        setAccessError(body.msg || "Your GitHub account does not have access to this app.");
        return;
      }
      if (!response.ok) {
        response = await response.json();
        alert("Error fetching user info : " + response.msg);
        return;
      }
      response = await response.json();
      setUserInfo({ ...(response.info || {}), role: response.role });
    }
    if (!publicView) fetchData();
  }, [publicView]);

  if (accessError) return <NoAccess message={accessError} />;

  // A page the role can't open shows the Summary instead (the server refuses
  // its data anyway).
  const role = publicView ? null : userInfo.role || null;
  const shown = viewExpInfo ? "experiments" : canOpen(page, role) ? page : "summary";

  return (
    <CurrentUserProvider value={{ user: userInfo, role: userInfo.role || null }}>
    <SearchListProvider>
      <LabListProvider>
        <DescriptorTemplateProvider>
          <div className="vl-app flex flex-col h-screen w-screen overflow-hidden">
              <NavBar
                page={viewExpInfo ? "labs" : shown}
                setPage={setPage}
                userInfo={userInfo}
                viewExpInfo={viewExpInfo}
                filterSlotRef={setFilterSlot}
                publicView={publicView}
              >
            {shown === "summary" && (
              <DashboardPage
                page="summary"
                filters={dashFilters}
                setFilters={setDashFilters}
                onShowLabs={openLabsPage}
                filterSlot={filterSlot}
                summaryTab={summaryTab}
                setSummaryTab={setSummaryTab}
                publicView={publicView}
              />
            )}
            {shown === "labs" && (
              <DashboardPage page="labs" filters={dashFilters} setFilters={setDashFilters} filterSlot={filterSlot} publicView={publicView} />
            )}
            {shown === "experiments" && !publicView && <ExperimentTable labName={labname} onBack={backToLabs} />}
            {shown === "onboard-exp" && <CreateRepoPage mode="experiment" onOpenHistory={() => setPage("report-repos")} />}
            {shown === "host-new" && (
              <HostNewLabPage
                isAdmin={userInfo.role === "admin"}
                onOpenQueue={() => setPage("queue")}
                onOpenHistory={() => setPage("report-repos")}
              />
            )}
            {shown === "host-update" && (
              <LabComponent
                {...{
                  setPresent,
                  jsonData,
                  loading,
                  present,
                  setLoading,
                }}
              />
            )}
            {shown === "queue" && <DeployLabComponent onAddLabs={setPage} />}
            {shown === "report-repos" && <CreateRepoPage mode="history" filterSlot={filterSlot} />}
            {shown === "report-hosting" && <AnalyticsComponent filterSlot={filterSlot} />}
            {shown === "users" && <UsersPage />}
            {shown === "help" && <HelpPage publicView={publicView} />}
              </NavBar>
          </div>
        </DescriptorTemplateProvider>
      </LabListProvider>
    </SearchListProvider>
    </CurrentUserProvider>
  );
}

const NoAccess = ({ message }) => (
  <div className="flex flex-col h-screen w-screen items-center justify-center bg-gray-100 p-6">
    <div className="bg-white rounded-lg shadow p-8 max-w-md text-center">
      <h1 className="text-2xl font-bold text-gray-800 mb-3">No access yet</h1>
      <p className="text-gray-600 mb-6">{message}</p>
      <button
        className="nav-logout-button"
        onClick={() => {
          localStorage.removeItem("accessToken");
          window.location.href = "/";
        }}
      >
        Sign out
      </button>
    </div>
  </div>
);

// Who can open each page. Everyone (signed in or not) has the Dashboard.
const PAGE_ROLES = {
  summary: null,
  labs: null,
  "onboard-exp": "admin",
  "host-new": "deployer",
  "host-update": "deployer",
  queue: "deployer",
  "report-repos": "admin",
  "report-hosting": "admin",
  users: "admin",
  help: null,
};
const RANK = { viewer: 1, reporter: 1, deployer: 2, admin: 3 };
const canOpen = (page, role) => {
  if (!(page in PAGE_ROLES)) return false;
  const needed = PAGE_ROLES[page];
  return !needed || (RANK[role] || 0) >= RANK[needed];
};

// The deploy queue: labs added from Hosting, deployed together with the
// Deploy button in the top bar.
const DeployLabComponent = ({ onAddLabs }) => {
  const { deployLabList } = useDeployLabList();
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="px-6 pt-5 pb-3">
        <h1 className="page-h">Deploy Queue</h1>
        <p className="page-sub">
          {deployLabList.length === 0 ? (
            <>
              No labs waiting. Add labs from{" "}
              <button type="button" className="table-link" onClick={() => onAddLabs("host-new")}>
                Host New Lab
              </button>{" "}
              or{" "}
              <button type="button" className="table-link" onClick={() => onAddLabs("host-update")}>
                Rehost Lab
              </button>
              .
            </>
          ) : (
            `${deployLabList.length} lab${deployLabList.length > 1 ? "s" : ""} in the queue. Choose each lab's workflow, then Deploy at the top right. When a lab is done, its message for the hosting request appears here.`
          )}
        </p>
      </div>
      <div className="flex flex-1 flex-col overflow-auto">
        <DeployMessages labs={deployLabList} />
        <DeployTable data={deployLabList} />
      </div>
    </div>
  );
};

const LabComponent = ({
  setPresent,
  jsonData,
  loading,

  present,
  setLoading,
}) => {
  // Rehost Lab: find a hosted lab, check or edit its
  // descriptor, and add it to the deploy queue (to redeploy or revert).
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="px-6 pt-5 pb-3">
        <h1 className="page-h">Rehost Lab</h1>
        <p className="page-sub">
          Find a lab, check its descriptor, and add it to the deploy queue to deploy its latest content or revert it.
        </p>
      </div>
      <div className="flex flex-1 flex-row flex-block overflow-hidden">
        <div className="flex flex-col w-2/5 overflow-hidden">
          <SearchBox setPresent={setPresent} present={present} />
        </div>
        <div className="relative flex flex-col w-3/5 overflow-hidden">
          <ResultViewBox
            present={present}
            json={jsonData}
            loading={loading}
            setLoading={setLoading}
          />
        </div>
      </div>
    </div>
  );
};

const AnalyticsComponent = ({ filterSlot }) => {
  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <AnalyticsTable filterSlot={filterSlot} />
    </div>
  );
};

export default Main;
