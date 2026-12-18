const { Pool, types } = require("pg");

// Return DATE columns as plain "YYYY-MM-DD" strings, not JavaScript Dates,
// so they never shift by a day because of the server's time zone.
types.setTypeParser(1082, (value) => value);

// pg lets sslmode in the URL override the ssl option below, so it is removed
// from the URL and TLS is configured here instead.
const withoutSslParams = (url) => {
  const parsed = new URL(url);
  for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) {
    parsed.searchParams.delete(key);
  }
  return parsed.toString();
};

const sslConfig = () => {
  if (process.env.DATABASE_SSL === "disable") return false;
  const ca = process.env.DATABASE_CA_CERT;
  if (ca) {
    // Supabase's CA certificate (Database settings > SSL configuration),
    // pasted into one environment variable; "\n" is turned back into newlines.
    return { ca: ca.replace(/\\n/g, "\n"), rejectUnauthorized: true };
  }
  // Encrypted, but without checking the server's certificate.
  return { rejectUnauthorized: false };
};

const createPool = (url = process.env.DATABASE_URL, options = {}) => {
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return new Pool({
    connectionString: withoutSslParams(url),
    ssl: sslConfig(),
    // Serverless functions each keep only a few connections; Supabase's
    // pooler does the real pooling.
    max: Number(process.env.DATABASE_POOL_MAX || 3),
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    ...options,
  });
};

let pool = null;

const getPool = () => {
  if (!pool) pool = createPool();
  return pool;
};

const query = (text, params) => getPool().query(text, params);

const closePool = async () => {
  if (pool) {
    const current = pool;
    pool = null;
    await current.end();
  }
};

module.exports = { createPool, getPool, query, closePool, withoutSslParams };
