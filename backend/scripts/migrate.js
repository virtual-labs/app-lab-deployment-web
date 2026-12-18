// Usage: npm run migrate
// Uses MIGRATION_DATABASE_URL (Supabase session pooler or direct connection)
// or, if that is not set, DATABASE_URL.
require("dotenv").config();
const { createPool } = require("../db/pool");
const { migrate } = require("../db/migrate");

const main = async () => {
  const pool = createPool(
    process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
    { max: 1 }
  );
  try {
    await migrate(pool);
  } finally {
    await pool.end();
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
