import { Router } from 'express';
import { UrlNotFoundError } from '../../exceptions/app-errors';
import { RedirectService } from './redirect.service';

// Same shape the alias rules allow. Anything else cannot exist, so we skip the cache and database.
const SHORT_CODE = /^[A-Za-z0-9_-]{3,30}$/;

export function createRedirectRouter(service: RedirectService): Router {
  const router = Router();

  router.get('/:shortCode', async (req, res) => {
    const shortCode = req.params['shortCode'] ?? '';
    if (!SHORT_CODE.test(shortCode)) throw new UrlNotFoundError();

    // Only the user-agent and referer headers are read. The client IP address is never looked at.
    const destination = await service.resolve(shortCode, {
      userAgent: req.get('user-agent'),
      referer: req.get('referer'),
    });
    // 302 + no-store: the destination can change and every click must reach us.
    res.set('Cache-Control', 'no-store');
    res.redirect(302, destination);
  });

  return router;
}
