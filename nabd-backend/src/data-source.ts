import 'dotenv/config';
import { DataSource, DataSourceOptions } from 'typeorm';
import { ALL_ENTITIES } from './entities';

export function getDataSourceOptions(): DataSourceOptions {
  const databaseUrl = process.env.DATABASE_URL || 'postgres://nabd:nabd@localhost:5432/nabd';

  const synchronize = process.env.DB_SYNC === 'true' && process.env.NODE_ENV !== 'production';

  if (synchronize && process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to start with synchronize in production');
  }

  return {
    type: 'postgres',
    url: databaseUrl,
    entities: ALL_ENTITIES,
    migrations: ['dist/migrations/*.js'],
    synchronize,
    migrationsRun: false,
  };
}

export const AppDataSource = new DataSource(getDataSourceOptions());
