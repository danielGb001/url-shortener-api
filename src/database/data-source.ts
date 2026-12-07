import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { config } from '../config';
import { Url } from '../modules/urls/url.entity';
import { User } from '../modules/users/user.entity';
import { SafeTypeOrmLogger } from './typeorm-logger';

export const dataSource = new DataSource({
  type: 'postgres',
  url: config.DATABASE_URL,
  entities: [User, Url],
  migrations: ['src/database/migrations/*.ts'],
  synchronize: false,
  uuidExtension: 'pgcrypto',
  logger: new SafeTypeOrmLogger(),
  logging: ['error', 'migration'],
});
