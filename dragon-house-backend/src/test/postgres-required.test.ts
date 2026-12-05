import pg from 'pg';
import { describe, expect, it } from 'vitest';

/**
 * PostgreSQL integration tests are skipped when DRAGON_HOUSE_TEST_DATABASE_URL is not set (convenient locally).
 * CI sets REQUIRE_POSTGRES_TESTS=true, which turns "not configured or not reachable" into an explicit failure
 * instead of a silent skip.
 */
const required = process.env.REQUIRE_POSTGRES_TESTS === 'true';

describe('PostgreSQL integration test environment', () => {
  it('is configured and reachable whenever PostgreSQL tests are required', async () => {
    if (!required) return;
    const url = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
    expect(url, 'DRAGON_HOUSE_TEST_DATABASE_URL must be set when REQUIRE_POSTGRES_TESTS=true').toBeTruthy();

    const pool = new pg.Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 10_000 });
    try {
      const { rows } = await pool.query<{ name: string }>('select current_database() as name');
      expect(rows[0]?.name, 'the test database name must contain "test" or "e2e"').toMatch(/(test|e2e)/iu);
    } finally {
      await pool.end();
    }
  });
});
