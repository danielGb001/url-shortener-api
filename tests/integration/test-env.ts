// Imported FIRST: points the app at a separate database before config is read.
const url = new URL(process.env.DATABASE_URL!);
url.pathname = '/shortener_test';
process.env.DATABASE_URL = url.toString();
process.env.REDIS_URL = 'redis://localhost:6380/1'; // Redis database 1; your dev data is in 0
process.env.LOG_LEVEL = 'fatal';
