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
  LOGIN_API,
} from "./utils/config_data";
import { LabListProvider } from "./utils/useLabList";
import { SearchListProvider } from "./utils/useSearchList";
import AddLab from "./components/AddLab";
import DeployTable from "./components/DeployTable";
import { useDeployLabList } from "./utils/useLabList";
import { USER_API } from "./utils/config_data";
import AnalyticsTable from "./components/AnalyticsTable";
import { useParams } from "react-router-dom";
import ExperimentTable from "./components/ExperimentTable";
import UsersPage from "./components/UsersPage";
import CreateRepoPage from "./components/repos/CreateRepoPage";
import DashboardPage from "./components/dashboard/DashboardPage";
import { CurrentUserProvider } from "./utils/useCurrentUser";

function Main() {
  const [present, setPresent] = useState(DEFAULT_SECTION);
  const [jsonData, setJsonData] = useState({});
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState(false);
  const [userInfo, setUserInfo] = useState({});
  const [showDeployTab, setShowDeployTab] = useState(false);
  const [viewAnalytics, setViewAnalytics] = useState(false);
  const [viewUsers, setViewUsers] = useState(false);
  const [viewCreateRepo, setViewCreateRepo] = useState(false);
  const [viewDashboard, setViewDashboard] = useState(false);
  const [accessError, setAccessError] = useState("");

  const { labname } = useParams();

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
    if (present.descriptorLink) fetchData();
  }, [present]);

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
        // Sign-in missing or expired: sign in again.
        localStorage.removeItem("accessToken");
        window.location.href = LOGIN_API;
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
    fetchData();
  }, []);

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
                viewExpInfo={viewExpInfo}
              >
            {!viewExpInfo && viewDashboard && <DashboardPage />}
            {!viewExpInfo && !viewDashboard && viewUsers && <UsersPage />}
            {!viewExpInfo && !viewDashboard && !viewUsers && viewCreateRepo && <CreateRepoPage />}
            {!viewExpInfo &&
              !viewDashboard &&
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
            {!viewExpInfo && !viewDashboard && !viewUsers && !viewCreateRepo && viewAnalytics && <AnalyticsComponent />}
            {viewExpInfo && <ExperimentTable labName={labname} />}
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
