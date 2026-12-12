import pg from 'pg';

const { Pool } = pg;

export function createPool(connectionString = process.env.DATABASE_URL) {
  return new Pool({ connectionString });
}

export const pool = createPool();

/**
 * Run a callback inside a single PostgreSQL transaction.
 * Automatically commits on success and rolls back on any error.
 */
export async function withTransaction(fn, dbPool = pool) {
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
