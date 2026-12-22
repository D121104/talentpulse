import 'reflect-metadata';
import { spawnSync } from 'child_process';
import { randomUUID } from 'crypto';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from '../../src/database/data-source-options';
import { initializeDatabase } from '../../src/database/initialize-database';

const dockerAvailable =
  spawnSync('docker', ['info'], { timeout: 5000, stdio: 'ignore' }).status ===
  0;
const databaseSuite = dockerAvailable ? describe : describe.skip;

databaseSuite('explicit initialization on disposable PostGIS', () => {
  const container = `tp-bootstrap-${randomUUID()}`;
  let port: number;
  let admin: DataSource;
  const sources: DataSource[] = [];

  jest.setTimeout(120000);

  beforeAll(async () => {
    const start = spawnSync(
      'docker',
      [
        'run',
        '--rm',
        '-d',
        '--name',
        container,
        '-e',
        'POSTGRES_PASSWORD=integration-only',
        '-p',
        '127.0.0.1::5432',
        'postgis/postgis:16-3.4',
      ],
      { encoding: 'utf8', timeout: 60000 },
    );
    if (start.status !== 0) throw new Error(start.stderr);
    const mapping = spawnSync('docker', ['port', container, '5432/tcp'], {
      encoding: 'utf8',
    });
    port = Number(mapping.stdout.trim().split(':').pop());
    for (let attempt = 0; attempt < 60; attempt++) {
      const probe = new DataSource({
        type: 'postgres',
        host: '127.0.0.1',
        port,
        username: 'postgres',
        password: 'integration-only',
        database: 'postgres',
      });
      try {
        await probe.initialize();
        admin = probe;
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    if (!admin) throw new Error('Disposable PostGIS did not become ready');
    await admin.query(`CREATE ROLE agent_checkpoint_runtime NOLOGIN`);
  });

  afterAll(async () => {
    for (const source of sources)
      if (source.isInitialized) await source.destroy();
    if (admin?.isInitialized) await admin.destroy();
    spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
  });

  async function database(): Promise<DataSource> {
    const name = `bootstrap_${randomUUID().replace(/-/g, '')}`;
    await admin.query(`CREATE DATABASE "${name}"`);
    const options = createDataSourceOptions({
      NODE_ENV: 'test',
      DB_HOST: '127.0.0.1',
      DB_PORT: port,
      DB_USERNAME: 'postgres',
      DB_PASSWORD: 'integration-only',
      DB_DATABASE: name,
    });
    if (options.type !== 'postgres') throw new Error('Postgres required');
    const source = new DataSource({
      ...options,
      installExtensions: false,
      subscribers: [],
    });
    await source.initialize();
    sources.push(source);
    return source;
  }

  it('bootstraps an extension-only database, retains migration-only DDL and reruns without changing data', async () => {
    const source = await database();
    await source.query(`CREATE EXTENSION postgis`);
    await expect(initializeDatabase(source)).resolves.toBe('baselined');
    const history = await source.query(
      `SELECT count(*)::int AS count FROM typeorm_migrations`,
    );
    expect(history[0].count).toBe(source.migrations.length);
    for (const entity of source.entityMetadatas) {
      const columns = await source.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
        [entity.tableName],
      );
      expect(
        columns.map((column: { column_name: string }) => column.column_name),
      ).toEqual(
        expect.arrayContaining(
          entity.columns.map((column) => column.databaseName),
        ),
      );
    }
    const indexes =
      await source.query(`SELECT indexname FROM pg_indexes WHERE indexname IN (
      'IDX_jobs_location_point_geog', 'IDX_companies_location_geog', 'UQ_cv_match_results_application')`);
    expect(indexes).toHaveLength(3);
    const checks = await source.query(`SELECT conname FROM pg_constraint
      WHERE conname IN ('CHK_online_cv_expected_salary', 'CHK_ai_chat_messages_status')`);
    expect(checks).toHaveLength(2);
    const packages = await source.query(
      `SELECT * FROM premium_packages ORDER BY code`,
    );
    expect(packages.length).toBeGreaterThan(0);
    await expect(initializeDatabase(source)).resolves.toBe('migrated');
    expect(
      await source.query(`SELECT * FROM premium_packages ORDER BY code`),
    ).toEqual(packages);

    // The compiled CLI must resolve src/* entity imports without ts-node.
    const compiled = spawnSync(
      process.execPath,
      [join(__dirname, '../../dist/database/bootstrap.js')],
      {
        encoding: 'utf8',
        timeout: 30000,
        env: {
          ...process.env,
          NODE_ENV: 'test',
          NODE_OPTIONS: [
            process.env.NODE_OPTIONS,
            '--require',
            join(__dirname, '../node-file-polyfill.cjs'),
          ]
            .filter(Boolean)
            .join(' '),
          DB_SSL_CA_FILE: '',
          DB_HOST: '127.0.0.1',
          DB_PORT: String(port),
          DB_USERNAME: 'postgres',
          DB_PASSWORD: 'integration-only',
          DB_DATABASE: String(source.options.database),
        },
      },
    );
    expect({ code: compiled.status, stderr: compiled.stderr }).toEqual({
      code: 0,
      stderr: '',
    });
    expect(compiled.stdout).toContain('migrated');
  });

  it('preserves untracked business data and creates no ledger', async () => {
    const source = await database();
    await source.query(
      `CREATE TABLE jobs (id integer PRIMARY KEY, sentinel text)`,
    );
    await source.query(`INSERT INTO jobs VALUES (1, 'preserve-me')`);
    await expect(initializeDatabase(source)).rejects.toThrow('not empty');
    expect(await source.query(`SELECT * FROM jobs`)).toEqual([
      { id: 1, sentinel: 'preserve-me' },
    ]);
    expect(
      (
        await source.query(`SELECT to_regclass('typeorm_migrations') AS ledger`)
      )[0].ledger,
    ).toBeNull();
  });

  it('removes existing chat session modes without deleting sessions or messages', async () => {
    const source = await database();
    await initializeDatabase(source);
    expect(
      await source.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'ai_chat_sessions' AND column_name = 'mode'`),
    ).toEqual([]);
    // Simulate a database still running the legacy schema.
    await source.undoLastMigration();
    await source.undoLastMigration();
    const userId = randomUUID();
    const sessionId = randomUUID();
    await source.query(
      `INSERT INTO "users" ("_id", "email", "password") VALUES ($1, $2, $3)`,
      [userId, 'chat-migration@example.test', 'unused'],
    );
    await source.query(
      `INSERT INTO "ai_chat_sessions" ("_id", "userId", "title", "mode") VALUES ($1, $2, 'Saved session', 'CV_ANALYSIS')`,
      [sessionId, userId],
    );
    await source.query(
      `INSERT INTO "ai_chat_messages" ("sessionId", "role", "status", "content", "clientMessageId") VALUES ($1, 'USER', 'COMPLETED', 'Saved message', $2)`,
      [sessionId, randomUUID()],
    );

    await expect(initializeDatabase(source)).resolves.toBe('migrated');
    const [session] = await source.query(
      `SELECT * FROM "ai_chat_sessions" WHERE "_id" = $1`,
      [sessionId],
    );
    expect(session).toMatchObject({
      _id: sessionId,
      userId,
      title: 'Saved session',
    });
    expect(session).not.toHaveProperty('mode');
    expect(
      await source.query(
        `SELECT "content" FROM "ai_chat_messages" WHERE "sessionId" = $1`,
        [sessionId],
      ),
    ).toEqual([{ content: 'Saved message' }]);

    await source.undoLastMigration();
    await source.undoLastMigration();
    expect(
      await source.query(
        `SELECT "mode" FROM "ai_chat_sessions" WHERE "_id" = $1`,
        [sessionId],
      ),
    ).toEqual([{ mode: 'JOB_SEARCH' }]);
  });

  it('refuses partial schemas and empty migration ledgers', async () => {
    const source = await database();
    await source.query(
      `CREATE TABLE typeorm_migrations (id serial, timestamp bigint, name varchar)`,
    );
    await expect(initializeDatabase(source)).rejects.toThrow(
      'empty migration history',
    );
    expect(
      (await source.query(`SELECT to_regclass('jobs') AS jobs`))[0].jobs,
    ).toBeNull();
  });

  it('rejects databases containing only user-defined types or empty schemas', async () => {
    const source = await database();
    await source.query(`CREATE TYPE operator_status AS ENUM ('PENDING')`);
    await expect(initializeDatabase(source)).rejects.toThrow('not empty');
    await source.query(`DROP TYPE operator_status`);
    await source.query(`CREATE SCHEMA operator_owned`);
    await expect(initializeDatabase(source)).rejects.toThrow('not empty');
    expect(
      (
        await source.query(`SELECT to_regclass('typeorm_migrations') AS ledger`)
      )[0].ledger,
    ).toBeNull();
  });

  it('applies pending migrations to tracked databases without synchronizing tables', async () => {
    const source = await database();
    await initializeDatabase(source);
    await source.query(
      `CREATE TABLE operator_sentinel (id integer PRIMARY KEY)`,
    );
    await source.query(`INSERT INTO operator_sentinel VALUES (42)`);
    await source.query(`DROP INDEX "UQ_cv_match_results_application"`);
    await source.query(
      `DELETE FROM typeorm_migrations WHERE name = 'PerApplicationCvMatchResult20261209003000'`,
    );
    await expect(initializeDatabase(source)).resolves.toBe('migrated');
    expect(await source.query(`SELECT * FROM operator_sentinel`)).toEqual([
      { id: 42 },
    ]);
    expect(
      (
        await source.query(
          `SELECT to_regclass('"UQ_cv_match_results_application"') AS idx`,
        )
      )[0].idx,
    ).not.toBeNull();
  });

  it('rolls back a failed baseline, including tables and history', async () => {
    const source = await database();
    const migration = source.migrations.find(
      (m) => m.name === 'Phase0Prerequisites20260826160000',
    );
    const original = migration.up;
    migration.up = async () => {
      throw new Error('injected failure');
    };
    try {
      await expect(initializeDatabase(source)).rejects.toThrow(
        'injected failure',
      );
      expect(
        (await source.query(`SELECT to_regclass('jobs') AS jobs`))[0].jobs,
      ).toBeNull();
      expect(
        (
          await source.query(
            `SELECT to_regclass('typeorm_migrations') AS ledger`,
          )
        )[0].ledger,
      ).toBeNull();
    } finally {
      migration.up = original;
    }
  });
});
