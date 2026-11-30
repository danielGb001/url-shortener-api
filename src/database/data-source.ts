import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { config } from '../config';
import { User } from '../modules/users/user.entity';

export const dataSource = new DataSource({
  type: 'postgres',
  url: config.DATABASE_URL,
  entities: [User],
  migrations: ['src/database/migrations/*.ts'],
  synchronize: false,
  uuidExtension: 'pgcrypto',
});
