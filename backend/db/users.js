const { query, getPool } = require("./pool");

// Reporter is a Viewer who may also edit the Reported date on the Dashboard:
// it ranks with Viewer, so it never passes a Deployer check.
const ROLES = ["viewer", "reporter", "deployer", "admin"];
const ROLE_RANK = { viewer: 1, reporter: 1, deployer: 2, admin: 3 };

const hasRole = (role, needed) => (ROLE_RANK[role] || 0) >= ROLE_RANK[needed];

// GitHub user names: letters, digits and single hyphens, at most 39 characters.
const isGithubLogin = (login) =>
  typeof login === "string" &&
  /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(login);

const toUser = (row) =>
  row && {
    login: row.github_login,
    name: row.name || "",
    avatarUrl: row.avatar_url || "",
    role: row.role,
    active: row.active,
    addedBy: row.added_by || "",
    updatedBy: row.updated_by || "",
    lastSeenAt: row.last_seen_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

const findUser = async (login, db = { query }) => {
  const { rows } = await db.query(
    "select * from app_users where lower(github_login) = lower($1)",
    [login]
  );
  return rows[0] || null;
};

// Used at every sign-in check: the active user's row, or null. Also keeps
// the GitHub name and picture up to date and notes when they were last seen
// (at most once an hour, to keep writes low).
const findActiveUserForSignIn = async (githubUser, db = { query }) => {
  const row = await findUser(githubUser.login, db);
  if (!row || !row.active) return null;
  const stale =
    !row.last_seen_at ||
    Date.now() - new Date(row.last_seen_at).getTime() > 60 * 60 * 1000;
  const changed =
    (githubUser.name || null) !== (row.name || null) ||
    (githubUser.avatarUrl || null) !== (row.avatar_url || null) ||
    githubUser.login !== row.github_login;
  if (stale || changed) {
    await db.query(
      `update app_users
          set last_seen_at = now(),
              github_login = $2,
              name = coalesce($3, name),
              avatar_url = coalesce($4, avatar_url)
        where id = $1`,
      [row.id, githubUser.login, githubUser.name || null, githubUser.avatarUrl || null]
    );
  }
  return row;
};

const listUsers = async (db = { query }) => {
  const { rows } = await db.query(
    `select * from app_users
      order by active desc,
               case role when 'admin' then 1 when 'deployer' then 2 else 3 end,
               lower(github_login)`
  );
  return rows;
};

const addUser = async ({ login, name, avatarUrl, role, addedBy }, db = { query }) => {
  const { rows } = await db.query(
    `insert into app_users (github_login, name, avatar_url, role, added_by, updated_by)
     values ($1, $2, $3, $4, $5, $5)
     on conflict do nothing
     returning *`,
    [login, name || null, avatarUrl || null, role, addedBy]
  );
  return rows[0] || null;
};

class UserChangeError extends Error {}

// Changes a user's role and/or access in one transaction, refusing any change
// that would leave the app without an active admin.
const updateUser = async (login, { role, active }, updatedBy) => {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    // Lock the admins so two admins demoting each other at once cannot both win.
    await client.query(
      "select id from app_users where role = 'admin' and active for update"
    );
    const { rows } = await client.query(
      "select * from app_users where lower(github_login) = lower($1) for update",
      [login]
    );
    const current = rows[0];
    if (!current) {
      await client.query("rollback");
      return null;
    }
    const nextRole = role || current.role;
    const nextActive = typeof active === "boolean" ? active : current.active;
    const losesAdmin =
      current.role === "admin" && current.active && (nextRole !== "admin" || !nextActive);
    if (losesAdmin) {
      const { rows: admins } = await client.query(
        "select count(*)::int as n from app_users where role = 'admin' and active"
      );
      if (admins[0].n <= 1) {
        throw new UserChangeError(
          "This is the only admin. Make another user an admin first."
        );
      }
    }
    const { rows: updated } = await client.query(
      `update app_users
          set role = $2, active = $3, updated_by = $4, updated_at = now()
        where id = $1
        returning *`,
      [current.id, nextRole, nextActive, updatedBy]
    );
    await client.query("commit");
    return updated[0];
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

const removeUser = async (login) => {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query(
      "select id from app_users where role = 'admin' and active for update"
    );
    const { rows } = await client.query(
      "select * from app_users where lower(github_login) = lower($1) for update",
      [login]
    );
    const current = rows[0];
    if (!current) {
      await client.query("rollback");
      return null;
    }
    if (current.role === "admin" && current.active) {
      const { rows: admins } = await client.query(
        "select count(*)::int as n from app_users where role = 'admin' and active"
      );
      if (admins[0].n <= 1) {
        throw new UserChangeError(
          "This is the only admin. Make another user an admin first."
        );
      }
    }
    await client.query("delete from app_users where id = $1", [current.id]);
    await client.query("commit");
    return current;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
};

module.exports = {
  ROLES,
  hasRole,
  isGithubLogin,
  toUser,
  findUser,
  findActiveUserForSignIn,
  listUsers,
  addUser,
  updateUser,
  removeUser,
  UserChangeError,
};
