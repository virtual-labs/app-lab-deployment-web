import React from "react";
import axios from "axios";
import { ADMIN_API } from "../utils/config_data";
import { useCurrentUser, ROLE_LABELS } from "../utils/useCurrentUser";

// Admins only: who may use the app, and with which role. The server checks
// every change too (admin only, never leaving the app without an admin).

const ROLE_HELP = {
  viewer: "Search labs, read descriptors, see Hosting Info",
  reporter: "Viewer, plus edit the Reported date on the Dashboard",
  deployer: "Viewer, plus add labs, edit descriptors, deploy and revert",
  admin: "Deployer, plus edit reported dates, create repositories and manage users on this page",
};

const errorText = (error) =>
  (error.response && error.response.data && error.response.data.msg) ||
  error.message ||
  "Something went wrong. Try again.";

const formatWhen = (value) => {
  if (!value) return "Never";
  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

function UsersPage() {
  const { user: me } = useCurrentUser();
  const [users, setUsers] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [message, setMessage] = React.useState(null);
  const [busy, setBusy] = React.useState("");
  const [login, setLogin] = React.useState("");
  const [role, setRole] = React.useState("deployer");
  const [search, setSearch] = React.useState("");

  const myLogin = ((me && me.login) || "").toLowerCase();

  const load = React.useCallback(async () => {
    try {
      const response = await axios.get(`${ADMIN_API}/users`);
      setUsers(response.data.users || []);
    } catch (error) {
      setMessage({ type: "error", text: errorText(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const replaceUser = (updated) =>
    setUsers((list) =>
      list.map((u) => (u.login.toLowerCase() === updated.login.toLowerCase() ? updated : u))
    );

  const addUser = async (e) => {
    e.preventDefault();
    const name = login.trim().replace(/^@/, "");
    if (!name) return;
    setBusy("add");
    setMessage(null);
    try {
      const response = await axios.post(`${ADMIN_API}/users`, { login: name, role });
      const added = response.data.user;
      setUsers((list) => [...list, added]);
      setLogin("");
      setMessage({
        type: "ok",
        text: `${added.login} added as ${ROLE_LABELS[added.role]}. They can sign in now.`,
      });
    } catch (error) {
      setMessage({ type: "error", text: errorText(error) });
    } finally {
      setBusy("");
    }
  };

  const change = async (u, changes, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(u.login);
    setMessage(null);
    try {
      const response = await axios.patch(
        `${ADMIN_API}/users/${encodeURIComponent(u.login)}`,
        changes
      );
      replaceUser(response.data.user);
    } catch (error) {
      setMessage({ type: "error", text: errorText(error) });
    } finally {
      setBusy("");
    }
  };

  const remove = async (u) => {
    if (!window.confirm(`Remove ${u.login}? They will no longer be able to sign in.`)) return;
    setBusy(u.login);
    setMessage(null);
    try {
      await axios.delete(`${ADMIN_API}/users/${encodeURIComponent(u.login)}`);
      setUsers((list) => list.filter((x) => x.login !== u.login));
      setMessage({ type: "ok", text: `${u.login} removed.` });
    } catch (error) {
      setMessage({ type: "error", text: errorText(error) });
    } finally {
      setBusy("");
    }
  };

  const counts = users.reduce(
    (acc, u) => {
      if (u.active) acc[u.role] += 1;
      else acc.off += 1;
      return acc;
    },
    { admin: 0, deployer: 0, reporter: 0, viewer: 0, off: 0 }
  );

  const shown = users.filter((u) => {
    const q = search.trim().toLowerCase();
    return !q || u.login.toLowerCase().includes(q) || (u.name || "").toLowerCase().includes(q);
  });

  return (
    <div className="flex flex-1 flex-col overflow-auto">
      <div className="flex flex-col gap-5 px-6 pt-5">
      <div>
        <h1 className="page-h">Users</h1>
        <p className="page-sub">Who can use the Lab Deployment tool, and what each person can do.</p>
      </div>

      <section className="dash-tiles" aria-label="Summary">
        {[
          ["Admins", counts.admin, "Manage users"],
          ["Deployers", counts.deployer, "Add labs, deploy, revert"],
          ["Reporters", counts.reporter, "Edit reported dates"],
          ["Viewers", counts.viewer, "Read only"],
          ["Access turned off", counts.off, "Cannot sign in"],
        ].map(([label, value, sub]) => (
          <div key={label} className="dash-tile">
            <span className="dash-tile-label">{label}</span>
            <span className="dash-tile-value">{value}</span>
            <span className="dash-tile-sub">{sub}</span>
          </div>
        ))}
      </section>

      <section className="vl-section">
        <div className="vl-section-head">
          <h2 className="vl-section-title">Add a user</h2>
        </div>
        <form className="vl-section-body flex flex-row flex-wrap items-end gap-3" onSubmit={addUser}>
          <label className="flex flex-col gap-1 filter-label">
            GitHub user name
            <input
              className="filter-input w-64"
              placeholder="e.g. octocat"
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              autoComplete="off"
              spellCheck="false"
              required
            />
          </label>
          <label className="flex flex-col gap-1 filter-label">
            Role
            <select className="filter-input w-40" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="viewer">Viewer</option>
              <option value="reporter">Reporter</option>
              <option value="deployer">Deployer</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <button className="btn-p" type="submit" disabled={busy === "add" || !login.trim()}>
            {busy === "add" ? "Adding..." : "Add user"}
          </button>
          <p className="w-full text-sm text-gray-600">
            {ROLE_LABELS[role]}: {ROLE_HELP[role]}.
          </p>
        </form>
      </section>

      {message && (
        <div role="status" className={`vl-message ${message.type === "error" ? "error" : "ok"}`}>
          {message.text}
        </div>
      )}
      </div>

      <section className="vl-section mx-6 mt-5 mb-10">
        <div className="vl-section-head">
          <h2 className="vl-section-title">
            All users <span className="vl-section-note">({shown.length} of {users.length})</span>
          </h2>
          <input
            type="search"
            className="filter-input w-72"
            placeholder="Search users"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search users"
          />
        </div>
      <div className="vl-section-body flush vl-table-wrap">
        <table className="w-full text-left users-table users-list">
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Access</th>
              <th>Added by</th>
              <th>Added on</th>
              <th>Last sign-in</th>
              <th aria-label="Actions"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={7} className="text-gray-500">Loading users...</td>
              </tr>
            )}
            {!loading && shown.length === 0 && (
              <tr>
                <td colSpan={7} className="text-gray-500">No users match.</td>
              </tr>
            )}
            {shown.map((u) => {
              const isMe = u.login.toLowerCase() === myLogin;
              const rowBusy = busy === u.login;
              return (
                <tr key={u.login} className={u.active ? "" : "inactive"}>
                  <td>
                    <div className="flex flex-row items-center gap-3">
                      <span className="users-avatar">
                        {u.avatarUrl ? <img src={u.avatarUrl} alt="" /> : u.login.charAt(0).toUpperCase()}
                      </span>
                      <span className="flex flex-col">
                        <a
                          href={`https://github.com/${u.login}`}
                          target="_blank"
                          rel="noreferrer"
                          className="table-link font-semibold"
                        >
                          {u.login}
                        </a>
                        {u.name && <span className="text-sm text-gray-500">{u.name}</span>}
                      </span>
                      {isMe && <span className="nav-badge">You</span>}
                    </div>
                  </td>
                  <td>
                    <select
                      className="filter-input"
                      value={u.role}
                      disabled={rowBusy || isMe}
                      title={isMe ? "Another admin must change your role" : "Change role"}
                      onChange={(e) => change(u, { role: e.target.value })}
                      aria-label={`Role of ${u.login}`}
                    >
                      <option value="viewer">Viewer</option>
                      <option value="reporter">Reporter</option>
                      <option value="deployer">Deployer</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td>
                    <span className={`users-status ${u.active ? "on" : "off"}`}>
                      {u.active ? "Active" : "Turned off"}
                    </span>
                  </td>
                  <td className="text-gray-600">{u.addedBy || ""}</td>
                  <td className="text-gray-600 whitespace-nowrap">{formatWhen(u.createdAt)}</td>
                  <td className="text-gray-600 whitespace-nowrap">{formatWhen(u.lastSeenAt)}</td>
                  <td>
                    {!isMe && (
                      <div className="flex flex-row gap-2 justify-end">
                        <button
                          className="users-secondary-button"
                          disabled={rowBusy}
                          onClick={() =>
                            change(
                              u,
                              { active: !u.active },
                              u.active ? `Turn off access for ${u.login}? You can turn it back on later.` : null
                            )
                          }
                        >
                          {u.active ? "Turn off" : "Turn on"}
                        </button>
                        <button className="users-danger-button" disabled={rowBusy} onClick={() => remove(u)}>
                          Remove
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </section>
    </div>
  );
}

export default UsersPage;
