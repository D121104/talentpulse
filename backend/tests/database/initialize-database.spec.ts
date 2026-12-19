import { DataSource } from 'typeorm';
import { initializeDatabase } from '../../src/database/initialize-database';

describe('explicit database initialization safety', () => {
  it('rejects an uninitialized connection', async () => {
    const source = new DataSource({ type: 'postgres' });
    await expect(initializeDatabase(source)).rejects.toThrow('initialized');
  });

  it('does not inspect or mutate a database with automatic synchronization enabled', async () => {
    const source = new DataSource({ type: 'postgres', synchronize: true });
    Object.defineProperty(source, 'isInitialized', { value: true });
    await expect(initializeDatabase(source)).rejects.toThrow('synchronize');
  });
});
