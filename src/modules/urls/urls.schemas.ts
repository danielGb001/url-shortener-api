import { z } from 'zod';

const RESERVED_ALIASES = new Set([
  'api', 'docs', 'health', 'ready', 'admin', 'login', 'register', 'static', 'assets', 'metrics',
]);

function isAllowedDestination(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  if (host === '[::1]' || host === '::1') return false;
  if (/^(0|10|127)\./.test(host)) return false;
  if (/^192\.168\./.test(host) || /^169\.254\./.test(host)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
  return true;
}

const DestinationSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine(isAllowedDestination, 'must be a public http or https URL');

const AliasSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{3,30}$/, 'must be 3-30 characters: letters, numbers, - or _')
  .refine((value) => !RESERVED_ALIASES.has(value.toLowerCase()), 'this alias is reserved');

const ExpiresAtSchema = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value))
  .refine((date) => date.getTime() > Date.now(), 'must be in the future');

// A cursor is base64url(JSON {t: timestamp text from Postgres, i: row id}).
// It is opaque to clients, and untrusted input to us: decode, then validate every field.
const CURSOR_TIMESTAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/;
const CursorPayloadSchema = z.object({
  t: z.string().regex(CURSOR_TIMESTAMP),
  i: z.string().uuid(),
});

const CursorSchema = z
  .string()
  .max(200)
  .transform((value, ctx) => {
    try {
      const json: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
      return CursorPayloadSchema.parse(json);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'invalid cursor' });
      return z.NEVER;
    }
  });

export const CreateLinkSchema = z.object({
  originalUrl: DestinationSchema,
  customAlias: AliasSchema.optional(),
  expiresAt: ExpiresAtSchema.optional(),
});

export const UpdateLinkSchema = z
  .object({
    originalUrl: DestinationSchema.optional(),
    customAlias: AliasSchema.optional(),
    expiresAt: ExpiresAtSchema.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');

export const ListLinksQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    sortBy: z.enum(['createdAt', 'clickCount', 'expiresAt']).default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
    status: z.enum(['active', 'inactive', 'expired']).optional(),
    q: z.string().trim().max(100).optional(),
    paginate: z.enum(['offset', 'cursor']).default('offset'),
    cursor: CursorSchema.optional(),
  })
  .refine((v) => !(v.paginate === 'cursor' || v.cursor) || v.sortBy === 'createdAt', {
    message: 'cursor pagination only supports sortBy=createdAt',
    path: ['sortBy'],
  });

export type CreateLinkBody = z.infer<typeof CreateLinkSchema>;
export type UpdateLinkBody = z.infer<typeof UpdateLinkSchema>;
export type ListLinksQuery = z.infer<typeof ListLinksQuerySchema>