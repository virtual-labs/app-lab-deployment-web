import React from "react";
import NavImg from "../media/download.png";
import { useDeployLabList } from "../utils/useLabList";

import axios from "axios";
import { useNavigate } from "react-router-dom";
import { useCurrentUser, ROLE_LABELS } from "../utils/useCurrentUser";

import { SEARCH_API, LOGIN_API } from "../utils/config_data";

// page: the page shown (a key below); setPage opens another.
const NavBar = ({ page, setPage, userInfo, viewExpInfo, filterSlotRef, publicView = false, children }) => {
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

  // The left menu. A group stays open until it is closed: selecting a closed
  // group opens it and its first page; selecting an open one closes it.
  const pages = [
    {
      key: "dashboard-group",
      label: "Dashboard",
      icon: <DashboardIcon />,
      children: [
        { key: "summary", label: "Summary", icon: <SummaryIcon /> },
        { key: "labs", label: "Labs and Experiments", icon: <LabsIcon /> },
      ],
    },
    // Onboard Lab: experiment repositories. A lab repository is step 1 of
    // Host New Lab.
    isAdmin && { key: "onboard-exp", label: "Onboard Lab", icon: <RepoIcon /> },
    canDeploy && { key: "host-new", label: "Host New Lab", icon: <PlusIcon /> },
    canDeploy && { key: "host-update", label: "Rehost Lab", icon: <RefreshIcon /> },
    canDeploy && {
      key: "queue",
      label: "View Deploy Queue",
      icon: <RocketIcon size={20} />,
      count: deployLabList.length,
    },
    isAdmin && {
      key: "reports-group",
      label: "Reports",
      icon: <ReportIcon />,
      children: [
        { key: "report-repos", label: "Onboarding History", icon: <RepoIcon /> },
        { key: "report-hosting", label: "Hosting History", icon: <HistoryIcon /> },
      ],
    },
    isAdmin && { key: "users", label: "Users", icon: <UsersIcon />, group: "Admin" },
    // The User Guide, for everyone signed in.
    !publicView && { key: "help", label: "Help", icon: <HelpIcon />, group: "Help" },
  ]
    .filter(Boolean)
    // Not signed in: only the Dashboard's two pages.
    .filter((p) => !publicView || p.key === "dashboard-group");

  const [collapsed, setCollapsed] = React.useState(() => {
    try {
      return localStorage.getItem("vl-sidenav-collapsed") === "1";
    } catch (e) {
      return false;
    }
  });
  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("vl-sidenav-collapsed", c ? "0" : "1");
      } catch (e) {
        // Remembering the choice is only a convenience.
      }
      return !c;
    });
  };

  // A lab's experiments are opened from Labs and Experiments.
  const currentPage = viewExpInfo ? "labs" : page;

  const goTo = (key) => {
    if (isDeploying && key !== currentPage) return;
    if (viewExpInfo) navigate("/dashboard");
    setPage(key);
  };

  const inHosting = currentPage === "host-new" || currentPage === "host-update";

  // Open groups. The group of the page shown always opens; the others keep
  // whatever the user chose.
  const groupOf = (key) => pages.find((p) => p.children && p.children.some((c) => c.key === key))?.key;
  const [openGroups, setOpenGroups] = React.useState(() => new Set([groupOf(currentPage)].filter(Boolean)));
  const currentGroup = groupOf(currentPage);
  React.useEffect(() => {
    if (currentGroup) setOpenGroups((open) => (open.has(currentGroup) ? open : new Set([...open, currentGroup])));
  }, [currentGroup]);
  const toggleGroup = (group) => {
    if (openGroups.has(group.key)) {
      setOpenGroups((open) => {
        const next = new Set(open);
        next.delete(group.key);
        return next;
      });
    } else {
      setOpenGroups((open) => new Set([...open, group.key]));
      if (!group.children.some((c) => c.key === currentPage)) goTo(group.children[0].key);
    }
  };

  const logout = () => {
    const conf = window.confirm("Are you sure you want to logout?");
    if (conf) {
      localStorage.removeItem("accessToken");
      window.location.href = "/";
    }
  };

  const login = userInfo?.login || "";
  const roleName = ROLE_LABELS[userInfo?.role] || "";

  return (
    <>
      <header className="vl-topbar">
        <div className="vl-logo-box">
          <img src={NavImg} alt="Virtual Labs" />
        </div>
        <div className="vl-title-block">
          <div className="vl-title">Virtual Labs — Lab Deployment</div>
          <div className="vl-subtitle">
            {publicView ? (
              "Labs and experiments hosted on Virtual Labs"
            ) : (
              <>
                {login ? `Signed in as ${login}` : "Signing in..."}
                {roleName && <>&nbsp;&nbsp;|&nbsp;&nbsp;Role: {roleName}</>}
              </>
            )}
          </div>
        </div>
        <div className="vl-top-actions">
          {inHosting && (
            <button className="btn-ghost" onClick={() => goTo("queue")}>
              <RocketIcon />
              View Deploy Queue{deployLabList.length > 0 && <span className="vl-queue-count">{deployLabList.length}</span>}
            </button>
          )}
          {currentPage === "queue" && deployLabList.length > 0 && (
            <button className="btn-p" onClick={deployLabs} disabled={isDeploying}>
              <RocketIcon />
              {isDeploying ? "Deploying " : "Deploy "}
              {deployLabList.length} lab{deployLabList.length > 1 ? "s" : ""}
            </button>
          )}
          {publicView ? (
            <a className="btn-p vl-signin" href={LOGIN_API}>
              <GithubIcon />
              Sign in with GitHub
            </a>
          ) : (
            <ProfileMenu user={userInfo} onLogout={logout} />
          )}
        </div>
      </header>
      <div className="vl-body">
        <nav
          className={`vl-sidenav ${collapsed ? "collapsed" : ""}`}
          aria-label="Pages"
        >
          <div className="vl-sidenav-items">
            {pages.map((p, i) => {
              if (p.children) {
                const childActive = p.children.some((c) => c.key === currentPage);
                return (
                  <div key={p.key} className="vl-sidenav-parent-wrap">
                    {/* A group stays open until the user closes it. Collapsed,
                        every page shows as an icon. */}
                    {!collapsed && (
                      <button
                        className={`vl-sidenav-item vl-sidenav-parent ${childActive ? "has-active" : ""}`}
                        aria-expanded={openGroups.has(p.key)}
                        disabled={isDeploying && !childActive && !openGroups.has(p.key)}
                        title={isDeploying && !childActive ? "A deployment is running: other pages open when it finishes" : undefined}
                        onClick={() => toggleGroup(p)}
                      >
                        <span className="vl-sidenav-icon">{p.icon}</span>
                        <span className="vl-sidenav-label">{p.label}</span>
                        <span className={`vl-sidenav-caret ${openGroups.has(p.key) ? "open" : ""}`} aria-hidden="true">
                          <CaretIcon />
                        </span>
                      </button>
                    )}
                    {(collapsed || openGroups.has(p.key)) &&
                      p.children.map((c) => {
                        const active = c.key === currentPage;
                        const locked = isDeploying && !active;
                        return (
                          <button
                            key={c.key}
                            className={`vl-sidenav-item vl-sidenav-sub ${active ? "on" : ""}`}
                            aria-current={active ? "page" : undefined}
                            disabled={locked}
                            title={
                              locked
                                ? "A deployment is running: other pages open when it finishes"
                                : collapsed
                                ? `${p.label}: ${c.label}`
                                : undefined
                            }
                            onClick={() => goTo(c.key)}
                          >
                            <span className="vl-sidenav-icon">{c.icon}</span>
                            <span className="vl-sidenav-label">{c.label}</span>
                          </button>
                        );
                      })}
                    {!collapsed && FILTER_PAGES[p.key]?.includes(currentPage) && !viewExpInfo && (
                      <div ref={filterSlotRef} className="vl-sidenav-filters" aria-label="Filters" />
                    )}
                  </div>
                );
              }
              const active = p.key === currentPage;
              const locked = isDeploying && !active;
              return (
                <React.Fragment key={p.key}>
                  {p.group && p.group !== (pages[i - 1] || {}).group && (
                    <div className="vl-sidenav-group">{p.group}</div>
                  )}
                  <button
                    className={`vl-sidenav-item ${active ? "on" : ""}`}
                    aria-current={active ? "page" : undefined}
                    disabled={locked}
                    title={
                      locked
                        ? "A deployment is running: other pages open when it finishes"
                        : collapsed
                        ? p.label + (p.count ? ` (${p.count})` : "")
                        : undefined
                    }
                    onClick={() => goTo(p.key)}
                  >
                    <span className="vl-sidenav-icon">
                      {p.icon}
                      {collapsed && p.count > 0 && (
                        <span className="vl-sidenav-dot">{p.count}</span>
                      )}
                    </span>
                    <span className="vl-sidenav-label">{p.label}</span>
                    {!collapsed && p.count > 0 && (
                      <span className="vl-sidenav-count">{p.count}</span>
                    )}
                  </button>
                </React.Fragment>
              );
            })}
            {currentPage === "experiments" && (
              <div className="vl-sidenav-item on" aria-current="page">
                <span className="vl-sidenav-icon">
                  <ListIcon />
                </span>
                <span className="vl-sidenav-label">Experiments</span>
              </div>
            )}
          </div>
          {isDeploying && (
            <div className="vl-sidenav-note" title="Deployment in progress">
              <span className="vl-sidenav-pulse" />
              <span className="vl-sidenav-label">Deployment in progress</span>
            </div>
          )}
          <button
            className="vl-sidenav-toggle"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand the menu" : "Collapse the menu"}
            title={collapsed ? "Expand the menu" : "Collapse the menu"}
          >
            <CollapseIcon flipped={collapsed} />
            <span className="vl-sidenav-label">Collapse menu</span>
          </button>
        </nav>
        <main className="vl-main">{children}</main>
      </div>
    </>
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

const Icon = ({ children, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const RepoIcon = () => (
  <Icon>
    <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v16H7.5A2.5 2.5 0 0 0 5 20.5z" />
    <path d="M5 20.5A2.5 2.5 0 0 0 7.5 23H19v-5" />
    <path d="M12 7v6M9 10h6" />
  </Icon>
);

const GithubIcon = () => (
  <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
  </svg>
);

const SummaryIcon = () => (
  <Icon>
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  </Icon>
);

const LabsIcon = () => (
  <Icon>
    <path d="M9 3h6" />
    <path d="M10 3v6l-5.5 9.5A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2.5L14 9V3" />
    <path d="M7.5 15h9" />
  </Icon>
);

const DashboardIcon = () => (
  <Icon>
    <rect x="3" y="3" width="7" height="9" rx="1.5" />
    <rect x="14" y="3" width="7" height="5" rx="1.5" />
    <rect x="14" y="12" width="7" height="9" rx="1.5" />
    <rect x="3" y="16" width="7" height="5" rx="1.5" />
  </Icon>
);

const UsersIcon = () => (
  <Icon>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
    <path d="M16 4.6a3.5 3.5 0 010 6.8M18.5 14.4c1.9.8 3 2.8 3 5.6" />
  </Icon>
);

const ListIcon = () => (
  <Icon>
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </Icon>
);

const CollapseIcon = ({ flipped }) => (
  <Icon size={18}>
    <g transform={flipped ? "rotate(180 12 12)" : undefined}>
      <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
    </g>
  </Icon>
);

const HelpIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" />
    <path d="M12 17h.01" />
  </Icon>
);

// Pages whose filters show in the left menu, under their group.
const FILTER_PAGES = {
  "dashboard-group": ["summary", "labs"],
  "reports-group": ["report-repos", "report-hosting"],
};

const CaretIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9l6 6 6-6" />
  </svg>
);

const RefreshIcon = () => (
  <Icon>
    <path d="M20 11a8 8 0 0 0-14.9-3.5L4 9" />
    <path d="M4 4v5h5" />
    <path d="M4 13a8 8 0 0 0 14.9 3.5L20 15" />
    <path d="M20 20v-5h-5" />
  </Icon>
);

const ReportIcon = () => (
  <Icon>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6M8 18v-4M12 18v-7M16 18v-2" />
  </Icon>
);

const HistoryIcon = () => (
  <Icon>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5M12 7v5l3 2" />
  </Icon>
);

const PlusIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const RocketIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
    <path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
    <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
  </svg>
);

export default NavBar;
