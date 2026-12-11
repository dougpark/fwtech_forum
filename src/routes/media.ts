import { Hono } from 'hono';
import { getDb, getSiteSettings } from '../lib/context';
import { checkRateLimit } from '../lib/rate-limit';
import { requireAuth, requireMember, type AppEnv } from '../middleware/auth';

const mediaRoutes = new Hono<AppEnv>();

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
};

mediaRoutes.post('/media/upload', requireAuth(), requireMember(), async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    const limit = await checkRateLimit(db, `media_upload:${user.id}`, { max: 10, windowMs: 10 * 60_000 });
    if (!limit.allowed) {
        c.header('Retry-After', String(limit.retryAfterSeconds));
        return c.json({ error: 'Too many photo uploads in a short time. Please wait a few minutes and try again.' }, 429);
    }
    const { maxImageSizeMb } = await getSiteSettings(db);
    const maxBytes = maxImageSizeMb * 1024 * 1024;

    const formData = await c.req.formData().catch(() => null);
    const file = formData?.get('file');
    if (!(file instanceof File)) {
        return c.json({ error: 'Please choose an image file to upload.' }, 400);
    }

    const ext = ALLOWED_IMAGE_TYPES[file.type];
    if (!ext) {
        return c.json({ error: 'Only JPG, PNG, WebP, and GIF images are supported.' }, 400);
    }
    if (file.size <= 0 || file.size > maxBytes) {
        return c.json({ error: `Image must be smaller than ${maxImageSizeMb} MB.` }, 400);
    }

    const key = `forum/${user.id}/${crypto.randomUUID()}.${ext}`;
    await c.env.BUCKET.put(key, await file.arrayBuffer(), {
        httpMetadata: { contentType: file.type },
    });

    return c.json({ key, url: `/api/media/${key}` }, 201);
});

mediaRoutes.get('/media/*', requireAuth(), requireMember(), async (c) => {
    const urlPath = new URL(c.req.url).pathname;
    const prefix = '/api/media/';
    const key = decodeURIComponent(urlPath.startsWith(prefix) ? urlPath.slice(prefix.length) : '');
    if (!key.startsWith('forum/') || key.includes('..') || key.includes('\\')) {
        return c.json({ error: 'Not found' }, 404);
    }

    const object = await c.env.BUCKET.get(key);
    if (!object) return c.json({ error: 'Not found' }, 404);

    const headers = new Headers();
    headers.set('Content-Type', object.httpMetadata?.contentType ?? 'application/octet-stream');
    headers.set('Cache-Control', 'private, max-age=3600');
    headers.set('X-Content-Type-Options', 'nosniff');
    if (object.httpEtag) headers.set('ETag', object.httpEtag);

    return new Response(object.body, { headers });
});

export default mediaRoutes;
