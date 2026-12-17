import { Request, RequestHandler, Router } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../../exceptions/app-errors';
import { validateBody } from '../../middlewares/validate';
import { CreateLinkSchema, ListLinksQuerySchema, UpdateLinkSchema } from './urls.schemas';
import { UrlsService } from './urls.service';

const IdSchema = z.string().uuid();

const userIdOf = (req: Request): string => {
  if (!req.user) throw new UnauthorizedError();
  return req.user.id;
};

export function createUrlsRouter(service: UrlsService, requireAuth: RequestHandler): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/', validateBody(CreateLinkSchema), async (req, res) => {
    const link = await service.create(userIdOf(req), req.body);
    res.status(201).json({ success: true, data: link });
  });

  router.get('/', async (req, res) => {
    const query = ListLinksQuerySchema.parse(req.query);
    const page = await service.list(userIdOf(req), query);
    res.json({ success: true, data: page.items, meta: page.meta });
  });

  router.get('/:id', async (req, res) => {
    const link = await service.get(userIdOf(req), IdSchema.parse(req.params['id']));
    res.json({ success: true, data: link });
  });

  router.patch('/:id', validateBody(UpdateLinkSchema), async (req, res) => {
    const link = await service.update(userIdOf(req), IdSchema.parse(req.params['id']), req.body);
    res.json({ success: true, data: link });
  });

  router.delete('/:id', async (req, res) => {
    await service.remove(userIdOf(req), IdSchema.parse(req.params['id']));
    res.status(204).end();
  });

  return router;
}
