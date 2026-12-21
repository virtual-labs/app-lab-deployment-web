import { createContext, useContext } from "react";

// The signed-in user and their app role (admin, deployer or viewer), as
// returned by /api/user. The server enforces every permission; the frontend
// only uses the role to hide buttons the user cannot use.
const RANK = { viewer: 1, deployer: 2, admin: 3 };

const CurrentUserContext = createContext({ user: {}, role: null });

const CurrentUserProvider = CurrentUserContext.Provider;

const useCurrentUser = () => {
  const { user, role } = useContext(CurrentUserContext);
  const can = (needed) => (RANK[role] || 0) >= RANK[needed];
  return { user, role, can, isAdmin: role === "admin", canDeploy: can("deployer") };
};

const ROLE_LABELS = { admin: "Admin", deployer: "Deployer", viewer: "Viewer" };

export { CurrentUserProvider, useCurrentUser, ROLE_LABELS };
