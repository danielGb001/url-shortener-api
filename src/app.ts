import { randomUUID } from 'node:crypto';
import express from 'express';
import pinoHttp from 'pino-http';
import { logger } from './logger';

export const app = express();

app.disable('x-powered-by');

app.use(
  pinoHttp({
    logger,
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && incoming ? incoming : randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
  }),
);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});
