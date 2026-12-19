import { DataSource, MigrationExecutor, QueryRunner } from 'typeorm';

// This is a closed historical baseline, not permission to fake future migrations.
const BASELINE_NAMES = [
  'Phase0Prerequisites20260826160000',
  'JobDatesUtc20260826160050',
  'ActiveJobLegacyReport20260826160100',
  'AiConsentScopeConstraints20260826160200',
  'CvParseContentVersion20260826160300',
  'AiServiceMatchMetadata20260826160400',
  'JobBoostExpiresAt20260827000000',
  'AddJobDetailsColumns20260905141500',
  'CandidateAssistantPersistence20260906160000',
  'JobIndexOutbox20260907170000',
  'RemoveCvMatchSensitiveFields20260907170000',
  'CvParseStructuredFields20260908060000',
  'CandidateAssistantIntegrity20260908100000',
  'JobIndexOutboxRepresentationVersion20260915000000',
  'AddSavedJobsAndJobApplicantViews20260915173000',
  'AddCompanyCoordinates20260916151000',
  'AddChatSystemTables20260917150000',
  'AddPremiumPackagesAndUserColumns20260918020000',
  'ApplicationStatusUpgrade20260919000000',
  'CreateInterviewTables20260919000001',
  'AiCvGenerationAndOnlineCvMetadata20260919010000',
  'AddJobCoordinates20260919183000',
  'CandidateCareerProfile20260920010000',
  'AlignCandidateAssistantPackageCopy20261102060000',
  'ConfigureChatbotPackageLimits20261102070000',
  'CandidateCvExpectedSalary20261102100000',
  'AssistantGenerationMetadata20261103110000',
  'AgentFoundationCheckpoints20261117120000',
  'CandidateAssistantExecutionLeases20261117150000',
  'AddGeographyAndJobBoostIndexes20261127010000',
  'DecoupleOnlineCvFromUserCv20261128162000',
  'PerApplicationCvMatchResult20261209003000',
];

async function hasUserObjects(runner: QueryRunner): Promise<boolean> {
  const rows = await runner.query(`
    SELECT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
        AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass
          AND d.objid = c.oid AND d.deptype = 'e')
      UNION ALL
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass
          AND d.objid = p.oid AND d.deptype = 'e')
      UNION ALL
      SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
        AND t.typtype IN ('e', 'd', 'r', 'm')
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_type'::regclass
          AND d.objid = t.oid AND d.deptype = 'e')
      UNION ALL
      SELECT 1 FROM pg_namespace n
      WHERE n.nspname !~ '^pg_' AND n.nspname NOT IN ('public', 'information_schema')
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_namespace'::regclass
          AND d.objid = n.oid AND d.deptype = 'e')
    ) AS present
  `);
  return rows[0].present;
}

export async function initializeDatabase(
  source: DataSource,
): Promise<'baselined' | 'migrated'> {
  if (!source.isInitialized) throw new Error('DataSource must be initialized');
  if (source.options.synchronize || source.options.migrationsRun) {
    throw new Error(
      'Disable synchronize and migrationsRun before initialization',
    );
  }
  if (source.options.type !== 'postgres' || source.options.schema) {
    throw new Error(
      'Initialization supports the default PostgreSQL public schema only',
    );
  }
  const runner = source.createQueryRunner();
  await runner.connect();
  try {
    // Session lock survives the per-migration commits on existing databases.
    await runner.query(`SELECT pg_advisory_lock(741913, 1)`);
    await runner.query(`SET search_path TO public`);
    const ledger = await runner.query(
      `SELECT to_regclass('public.typeorm_migrations') IS NOT NULL AS present`,
    );
    const executor = new MigrationExecutor(source, runner);
    executor.transaction = 'each';
    if (ledger[0].present) {
      const history: { name: string; timestamp: string }[] = await runner.query(
        `SELECT name, timestamp FROM public.typeorm_migrations ORDER BY id`,
      );
      const known = new Map(
        source.migrations.map((m) => [m.name ?? m.constructor.name, m]),
      );
      if (
        history.length === 0 ||
        history.some(
          (row) =>
            !known.has(row.name) || !row.name.endsWith(String(row.timestamp)),
        ) ||
        new Set(history.map((row) => row.name)).size !== history.length
      ) {
        throw new Error(
          'Unrecognized or empty migration history; operator migration required',
        );
      }
      await executor.executePendingMigrations();
      return 'migrated';
    }
    if (await hasUserObjects(runner)) {
      throw new Error(
        'Database is not empty; operator-reviewed baseline migration required',
      );
    }

    const migrations = await executor.getAllMigrations();
    const baseline = migrations.filter((m) => BASELINE_NAMES.includes(m.name));
    if (baseline.length !== BASELINE_NAMES.length) {
      throw new Error('Historical baseline migration set is incomplete');
    }
    await runner.startTransaction();
    try {
      await runner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
      await runner.query(`CREATE EXTENSION IF NOT EXISTS postgis`);
      // Generate CREATE DDL only after proving there are no user objects. Do
      // not call synchronize(): all baseline DDL must use this transaction.
      const schema = await source.driver.createSchemaBuilder().log();
      for (const query of schema.upQueries) {
        await runner.query(query.query, query.parameters);
      }
      // Restore only the legacy empty columns needed by historical migrations.
      // Their up() implementations then produce the real indexes, constraints,
      // checkpoint grants and package seeds, rather than fake migration records.
      await runner.query(`ALTER TABLE "user_cvs" ADD COLUMN "onlineCvId" uuid`);
      await runner.query(
        `ALTER TABLE "premium_packages" ADD COLUMN "ai_quota" integer NOT NULL DEFAULT 50`,
      );
      await runner.query(
        `ALTER TABLE "premium_packages" DROP COLUMN "chatbot_daily_limit"`,
      );
      await runner.query(
        `ALTER TABLE "payment_orders" DROP COLUMN "package_id"`,
      );
      await runner.query(
        `ALTER TABLE "online_cvs" DROP COLUMN "expectedSalaryVndMonthly", DROP COLUMN "shareExpectedSalary"`,
      );
      await runner.query(
        `ALTER TABLE "ai_chat_messages" DROP COLUMN "generationMetadata"`,
      );
      await runner.query(`CREATE TABLE public.typeorm_migrations (
        id SERIAL PRIMARY KEY, timestamp bigint NOT NULL, name varchar NOT NULL
      )`);
      for (const migration of baseline) {
        await migration.instance.up(runner);
        await runner.query(
          `INSERT INTO public.typeorm_migrations(timestamp, name) VALUES ($1, $2)`,
          [migration.timestamp, migration.name],
        );
      }
      await runner.commitTransaction();
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    }
    await executor.executePendingMigrations();
    return 'baselined';
  } finally {
    try {
      await runner.query(`SELECT pg_advisory_unlock(741913, 1)`);
    } finally {
      await runner.release();
    }
  }
}
