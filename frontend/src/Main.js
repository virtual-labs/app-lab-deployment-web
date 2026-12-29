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
import AddLab from "./components/AddLab";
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
  const [modal, setModal] = useState(false);
  const [userInfo, setUserInfo] = useState({});
  const [showDeployTab, setShowDeployTab] = useState(false);
  const [viewAnalytics, setViewAnalytics] = useState(false);
  const [viewUsers, setViewUsers] = useState(false);
  const [viewCreateRepo, setViewCreateRepo] = useState(false);
  const [viewDashboard, setViewDashboard] = useState(publicView);
  const [viewLabs, setViewLabs] = useState(false);
  // Filters shared by the Dashboard and Labs and Experiments pages.
  const [dashFilters, setDashFilters] = useState(NO_FILTERS);
  // The dashboard filters show in the left menu: the menu gives this slot,
  // and DashboardPage draws the filters into it.
  const [filterSlot, setFilterSlot] = useState(null);
  // The Summary's open tab, kept while moving between pages.
  const [summaryTab, setSummaryTab] = useState("fy");
  const openLabsPage = () => {
    setViewDashboard(false);
    setViewLabs(true);
  };
  const [accessError, setAccessError] = useState("");

  const { labname } = useParams();
  const navigate = useNavigate();

  // Back from a lab's experiments to Labs and Experiments, with the filters
  // still set.
  const backToLabs = () => {
    navigate("/dashboard");
    setShowDeployTab(false);
    setViewAnalytics(false);
    setViewUsers(false);
    setViewCreateRepo(false);
    setViewDashboard(false);
    setViewLabs(true);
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
      // Viewers and Reporters cannot deploy, so they start on the Dashboard.
      if (response.role === "viewer" || response.role === "reporter") setViewDashboard(true);
    }
    if (!publicView) fetchData();
  }, [publicView]);

  if (accessError) return <NoAccess message={accessError} />;

  return (
    <CurrentUserProvider value={{ user: userInfo, role: userInfo.role || null }}>
    <SearchListProvider>
      <LabListProvider>
        <DescriptorTemplateProvider>
          <div className="vl-app flex flex-col h-screen w-screen overflow-hidden">
            {modal && <AddLab setModal={setModal} />}
              <NavBar
                setModal={setModal}
                setShowDeployTab={setShowDeployTab}
                showDeployTab={showDeployTab}
                userInfo={userInfo}
                setViewAnalytics={setViewAnalytics}
                viewAnalytics={viewAnalytics}
                setViewUsers={setViewUsers}
                viewUsers={viewUsers}
                setViewCreateRepo={setViewCreateRepo}
                viewCreateRepo={viewCreateRepo}
                setViewDashboard={setViewDashboard}
                viewDashboard={viewDashboard}
                setViewLabs={setViewLabs}
                viewLabs={viewLabs}
                viewExpInfo={viewExpInfo}
                filterSlotRef={setFilterSlot}
                publicView={publicView}
              >
            {!viewExpInfo && viewDashboard && (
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
            {!viewExpInfo && !viewDashboard && viewLabs && (
              <DashboardPage page="labs" filters={dashFilters} setFilters={setDashFilters} filterSlot={filterSlot} publicView={publicView} />
            )}
            {!viewExpInfo && !viewDashboard && !viewLabs && viewUsers && <UsersPage />}
            {!viewExpInfo && !viewDashboard && !viewLabs && !viewUsers && viewCreateRepo && <CreateRepoPage />}
            {!viewExpInfo &&
              !viewDashboard &&
              !viewLabs &&
              !viewAnalytics &&
              !viewUsers &&
              !viewCreateRepo &&
              (showDeployTab ? (
                <DeployLabComponent />
              ) : (
                <LabComponent
                  {...{
                    setPresent,
                    jsonData,
                    loading,
                    present,
                    setLoading,
                  }}
                />
              ))}
            {!viewExpInfo && !viewDashboard && !viewLabs && !viewUsers && !viewCreateRepo && viewAnalytics && <AnalyticsComponent />}
            {viewExpInfo && !publicView && <ExperimentTable labName={labname} onBack={backToLabs} />}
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

const DeployLabComponent = () => {
  const { deployLabList } = useDeployLabList();
  return (
    <>
      <DeployTable data={deployLabList} />
    </>
  );
};

const LabComponent = ({
  setPresent,
  jsonData,
  loading,

  present,
  setLoading,
}) => {
  return (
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
  );
};

const AnalyticsComponent = () => {
  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <AnalyticsTable />
    </div>
  );
};

export default Main;
