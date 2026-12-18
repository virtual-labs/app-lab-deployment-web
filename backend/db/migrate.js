const fs = require("fs");
const path = require("path");

const MIGRATIONS_DIR = path.join(__dirname, "migrations");

const ensureMigrationsTable = async (client) => {
  await client.query(`
    create table if not exists schema_migrations (
      version text primary key,
      applied_at timestamptz not null default now()
    );
    alter table schema_migrations enable row level security;
  `);
  await client.query(`
    do $$
    begin
      if exists (select 1 from pg_roles where rolname = 'anon') then
        execute 'revoke all on table public.schema_migrations from anon';
      end if;
      if exists (select 1 from pg_roles where rolname = 'authenticated') then
        execute 'revoke all on table public.schema_migrations from authenticated';
      end if;
    end
    $$;
  `);
};

// Applies every .sql file in db/migrations that has not run yet, in name
// order, each in its own transaction. Safe to run on every deploy.
const migrate = async (pool, { dir = MIGRATIONS_DIR, log = console.log } = {}) => {
  const client = await pool.connect();
  const applied = [];
  try {
    await ensureMigrationsTable(client);
    const files = fs
      .readdirSync(dir)
      .filter((file) => file.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const version = file.replace(/\.sql$/, "");
      await client.query("begin");
      try {
        // Stops two deploys from applying the same migration at once.
        await client.query("select pg_advisory_xact_lock(727274001)");
        const { rowCount } = await client.query(
          "select 1 from schema_migrations where version = $1",
          [version]
        );
        if (rowCount === 0) {
          await client.query(fs.readFileSync(path.join(dir, file), "utf8"));
          await client.query(
            "insert into schema_migrations (version) values ($1)",
            [version]
          );
          applied.push(version);
          log(`Applied migration ${version}`);
        }
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw new Error(`Migration ${version} failed: ${error.message}`);
      }
    }
  } finally {
    client.release();
  }
  if (applied.length === 0) log("Database is up to date");
  return applied;
};

module.exports = { migrate };
