import React from "react";
import NavImg from "../media/download.png";
import { useDeployLabList } from "../utils/useLabList";

import axios from "axios";
import { useNavigate } from "react-router-dom";
import { useCurrentUser, ROLE_LABELS } from "../utils/useCurrentUser";

import { SEARCH_API } from "../utils/config_data";

const NavBar = ({
  setModal,
  showDeployTab,
  setShowDeployTab,
  userInfo,
  viewAnalytics,
  setViewAnalytics,
  viewExpInfo,
  viewUsers,
  setViewUsers,
  viewDashboard,
  setViewDashboard,
}) => {
  const { isAdmin, canDeploy } = useCurrentUser();
  const { deployLabList, setDeployLabList } = useDeployLabList();
  const navigate = useNavigate();
  const [deployLoading, setDeployLoading] = React.useState(false);
  let isDeploying = false || deployLoading;

  const getNextTag = (latestTag) => {
    if (latestTag === "") return "1.0.0";
    latestTag = latestTag.slice(1);
    const [major, minor, patch] = latestTag.split(".");
    return `${major}.${minor}.${parseInt(patch) + 1}`;
  };

  const updateDeployList = async (repoName, obj) => {
    setDeployLabList((prev) =>
      prev.map((lab) => {
        if (lab.repoName === repoName) {
          return { ...lab, ...obj };
        }
        return lab;
      })
    );
  };

  const getStatus = async (item) => {
    const response = await axios.post(SEARCH_API + "/status", {
      repoName: item.repoName,
      workflowRunId: item.workflowRunId,
      access_token: localStorage.getItem("accessToken"),
    });
    const { status, conclusion } = response.data;
    updateDeployList(item.repoName, { status, conclusion });

    if (conclusion === null) {
      setTimeout(async () => await getStatus(item), 5000);
    } else if (conclusion === "success") {
      try {
        let newTag = "v" + getNextTag(item.latestTag);
        let resp;
        if (!item.revert) {
          updateDeployList(item.repoName, { status: "adding_tag" });
          let resp = await axios.post(SEARCH_API + "/create_tag", {
            repo: item.repoName,
            tagName: newTag,
            access_token: localStorage.getItem("accessToken"),
          });
          if (resp.status !== 200) {
            throw new Error("Error creating tag");
          }
          updateDeployList(item.repoName, { status: "adding_analytics" });
          resp = await axios.post(SEARCH_API + "/add_analytics", item);
          if (resp.status !== 200) {
            throw new Error("Error adding analytics");
          }
          updateDeployList(item.repoName, {
            status: "done",
            latestTag: newTag,
          });
        } else {
          updateDeployList(item.repoName, { status: "adding_analytics" });
          resp = await axios.post(SEARCH_API + "/add_analytics", item);
          if (resp.status !== 200) {
            throw new Error("Error adding analytics");
          }
          updateDeployList(item.repoName, { status: "done" });
        }
      } catch (err) {
        console.log(err);
        setDeployLabList((prev) =>
          prev.map((lab) => {
            if (lab.repoName === item.repoName) {
              return { ...lab, status: "failed", conclusion: "failed" };
            }
            return lab;
          })
        );
      }
    }
  };

  const deployLab = async (lab) => {
    const response = await axios.post(SEARCH_API + "/deploy", {
      access_token: localStorage.getItem("accessToken"),
      repoName: lab.repoName,
      workflowName: lab.selectedWorkflow,
    });
    let data = response.data;
    return data;
  };

  const deployLabs = async () => {
    try {
      if (isDeploying) return;

      // return;
      setDeployLabList(
        deployLabList.map((lab) => ({
          ...lab,
          status: "waiting",
          conclusion: null,
        }))
      );
      setDeployLoading(true);
      const responses = await Promise.all(
        deployLabList.map(async (lab) => {
          try {
            if (lab.revert) {
              updateDeployList(lab.repoName, { status: "reverting" });
              await axios.post(SEARCH_API + "/revert_tag", {
                access_token: localStorage.getItem("accessToken"),
                repoName: lab.repoName,
                tagName: lab.prevTag,
              });
              const data = await deployLab(lab);
              return { ...lab, ...data, status: "started", conclusion: null };
            } else {
              const data = await deployLab(lab);
              return { ...lab, ...data, status: "started", conclusion: null };
            }
          } catch (error) {
            return {
              ...lab,
              status: "failed",
              conclusion: error.message || "failed",
            };
          }
        })
      );
      setDeployLabList(responses);
      responses.forEach((lab) => {
        if (lab.status === "started") {
          setTimeout(() => getStatus(lab), 1000);
        }
      });
      console.log("Data from all requests:", responses);
    } catch (error) {
      console.error(error);
      alert("Error deploying labs");
    } finally {
      setDeployLoading(false);
    }
  };

  deployLabList.forEach((lab) => {
    isDeploying =
      isDeploying ||
      lab.status === "started" ||
      lab.status === "queued" ||
      lab.status === "in_progress" ||
      lab.status === "waiting";
  });

  const pages = [
    { key: "dashboard", label: "Dashboard" },
    { key: "search", label: "Lab Search" },
    canDeploy && { key: "deploy", label: `Deploy List (${deployLabList.length})` },
    { key: "hosting", label: "Hosting Info" },
    isAdmin && { key: "users", label: "Users" },
  ].filter(Boolean);

  const currentPage = viewExpInfo
    ? "experiments"
    : viewDashboard
    ? "dashboard"
    : viewUsers
    ? "users"
    : viewAnalytics
    ? "hosting"
    : showDeployTab
    ? "deploy"
    : "search";

  const currentLabel =
    currentPage === "experiments"
      ? "Experiments"
      : (pages.find((p) => p.key === currentPage) || pages[0]).label;

  const goTo = (key) => {
    if (isDeploying && key !== currentPage) return;
    if (viewExpInfo) navigate("/dashboard");
    setShowDeployTab(key === "deploy");
    setViewAnalytics(key === "hosting");
    setViewUsers(key === "users");
    setViewDashboard(key === "dashboard");
  };

  const logout = () => {
    const conf = window.confirm("Are you sure you want to logout?");
    if (conf) {
      localStorage.removeItem("accessToken");
      window.location.href = "/";
    }
  };

  return (
    <div className="navbar-no-shadow-container w-nav">
      <div className="navbar-wrapper h-14">
        <img src={NavImg} loading="lazy" width="80" af-el="nav-img" alt="" />
        <div af-el="nav-title" className="text-block">
          Lab Deployment
        </div>
        <div className="flex flex-1 flex-row items-center justify-end gap-3">
          {currentPage === "deploy" && deployLabList.length > 0 && (
            <button
              className="nav-action-button"
              onClick={deployLabs}
              disabled={isDeploying}
            >
              {isDeploying ? "Deploying " : "Deploy "}
              {deployLabList.length} lab{deployLabList.length > 1 ? "s" : ""}
            </button>
          )}
          {canDeploy && (
          <button
            className="nav-round-button"
            onClick={() => setModal(true)}
            title="Add a lab"
            aria-label="Add a lab"
          >
            <PlusIcon />
          </button>
          )}
          {canDeploy && (
          <button
            className="nav-round-button relative"
            onClick={() => goTo(currentPage === "deploy" ? "search" : "deploy")}
            title={
              currentPage === "deploy"
                ? "Back to Lab Search"
                : `Deploy list (${deployLabList.length})`
            }
            aria-label="Deploy list"
            disabled={isDeploying && currentPage !== "deploy"}
          >
            <RocketIcon />
            {deployLabList.length > 0 && (
              <span className="nav-count-badge">{deployLabList.length}</span>
            )}
          </button>
          )}
          <PageMenu
            pages={pages}
            currentPage={currentPage}
            currentLabel={currentLabel}
            goTo={goTo}
            locked={isDeploying}
          />
          <ProfileMenu user={userInfo} onLogout={logout} />
        </div>
      </div>
    </div>
  );
};

// Closes a dropdown when the user clicks anywhere outside it.
const useOutsideClose = (open, setOpen) => {
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);
  return ref;
};

const PageMenu = ({ pages, currentPage, currentLabel, goTo, locked }) => {
  const [open, setOpen] = React.useState(false);
  const ref = useOutsideClose(open, setOpen);
  return (
    <div className="relative" ref={ref}>
      <button
        className="nav-page-label"
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {currentLabel}
        <ChevronIcon />
      </button>
      {open && (
        <div className="nav-dropdown nav-page-dropdown" role="menu">
          {pages.map((p) => (
            <button
              key={p.key}
              role="menuitem"
              className={`nav-menu-item ${
                p.key === currentPage ? "selected" : ""
              }`}
              disabled={locked && p.key !== currentPage}
              onClick={() => {
                goTo(p.key);
                setOpen(false);
              }}
            >
              {p.label}
            </button>
          ))}
          {locked && (
            <div className="nav-menu-note">
              Deployment in progress: other pages open when it finishes.
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const ProfileMenu = ({ user, onLogout }) => {
  const [open, setOpen] = React.useState(false);
  const ref = useOutsideClose(open, setOpen);
  const login = user?.login || "";
  const name = user?.name || login;
  const initial = (name || "?").charAt(0).toUpperCase();
  return (
    <div className="relative" ref={ref}>
      <button
        className="nav-profile-icon"
        onClick={() => setOpen(!open)}
        title={login ? `Signed in as ${login}` : "Profile"}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {user?.avatar_url ? (
          <img src={user.avatar_url} alt="" />
        ) : (
          <span>{initial}</span>
        )}
      </button>
      {open && (
        <div className="nav-dropdown nav-profile-dropdown" role="menu">
          <div className="nav-profile-card">
            <div className="flex flex-row gap-2 mb-1">
              {user?.role && (
                <span className="nav-badge dark">{ROLE_LABELS[user.role]}</span>
              )}
              {login && <span className="nav-badge">@{login}</span>}
            </div>
            <div className="nav-profile-name">{name || "Signed in"}</div>
            {user?.email && (
              <div className="nav-profile-email">{user.email}</div>
            )}
          </div>
          <div className="flex justify-end">
            <button className="nav-logout-button" onClick={onLogout}>
              Logout
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const PlusIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const RocketIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
    <path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
    <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
  </svg>
);

const ChevronIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ml-2">
    <path d="M6 9l6 6 6-6" />
  </svg>
);

export default NavBar;
