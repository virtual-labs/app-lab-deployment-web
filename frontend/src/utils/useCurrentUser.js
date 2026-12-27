import { createContext, useContext } from "react";

// The signed-in user and their app role (admin, deployer, reporter or viewer), as
// returned by /api/user. The server enforces every permission; the frontend
// only uses the role to hide buttons the user cannot use.
// A Reporter ranks with Viewer, and may also edit the Dashboard's Reported date.
const RANK = { viewer: 1, reporter: 1, deployer: 2, admin: 3 };

const CurrentUserContext = createContext({ user: {}, role: null });

const CurrentUserProvider = CurrentUserContext.Provider;

const useCurrentUser = () => {
  const { user, role } = useContext(CurrentUserContext);
  const can = (needed) => (RANK[role] || 0) >= RANK[needed];
  return {
    user,
    role,
    can,
    isAdmin: role === "admin",
    canDeploy: can("deployer"),
    canEditReportedDate: role === "admin" || role === "reporter",
  };
};

const ROLE_LABELS = { admin: "Admin", deployer: "Deployer", reporter: "Reporter", viewer: "Viewer" };

export { CurrentUserProvider, useCurrentUser, ROLE_LABELS };
