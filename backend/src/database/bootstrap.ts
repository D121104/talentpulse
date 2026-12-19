import 'reflect-metadata';
import 'dotenv/config';
import { resolve } from 'path';
import { register } from 'tsconfig-paths';
import { DataSource } from 'typeorm';
import { createDataSourceOptions } from './data-source-options';
import { initializeDatabase } from './initialize-database';

async function main(): Promise<void> {
  // TypeScript preserves src/* imports; the pruned image has only dist/.
  const unregister = register({
    baseUrl: resolve(__dirname, '..'),
    paths: { 'src/*': ['*'] },
  });
  const options = createDataSourceOptions();
  if (options.type !== 'postgres') throw new Error('PostgreSQL is required');
  const source = new DataSource({
    ...options,
    installExtensions: false,
    migrationsRun: false,
    synchronize: false,
  });
  try {
    await source.initialize();
    const result = await initializeDatabase(source);
    process.stdout.write(`Database initialization complete: ${result}.\n`);
  } finally {
    if (source.isInitialized) await source.destroy();
    unregister();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    // Provider errors can contain connection details or SQL data. Keep CLI
    // diagnostics bounded; the operator can inspect the database separately.
    process.stderr.write(
      'Database initialization failed. Requires an empty PostGIS database or valid TypeORM migration history; provision agent_checkpoint_runtime first. Untracked/partial databases require an operator-reviewed migration.\n',
    );
    const code = error instanceof Error && 'code' in error ? error.code : null;
    if (typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code)) {
      process.stderr.write(`Database error code: ${code}\n`);
    }
    process.exitCode = 1;
  });
}
