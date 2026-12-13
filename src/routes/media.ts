import { Hono } from 'hono';
import { getDb, getSiteSettings } from '../lib/context';
import { checkRateLimit } from '../lib/rate-limit';
import { requireAuth, requireEditor, requireMember, type AppEnv } from '../middleware/auth';

const mediaRoutes = new Hono<AppEnv>();

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
};

const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB

function isPdfMagicBytes(buffer: ArrayBuffer): boolean {
    if (buffer.byteLength < 5) return false;
    const bytes = new Uint8Array(buffer, 0, 5);
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d; // %PDF-
}

function sanitizePdfFilename(rawName: string): { displayName: string; slug: string } {
    const base = rawName.replace(/^.*[/\\]/, '').replace(/[\r\n"<>|?*]/g, '').trim() || 'document.pdf';
    const displayName = base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
    const stem = displayName.slice(0, -4).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'document';
    return { displayName: displayName.slice(0, 120), slug: stem };
}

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

// Staff-only PDF upload (lecture notes, handouts, guides).
mediaRoutes.post('/media/upload-pdf', requireAuth(), requireMember(), requireEditor(), async (c) => {
    const db = getDb(c);
    const user = c.get('user');
    const limit = await checkRateLimit(db, `media_pdf_upload:${user.id}`, { max: 10, windowMs: 10 * 60_000 });
    if (!limit.allowed) {
        c.header('Retry-After', String(limit.retryAfterSeconds));
        return c.json({ error: 'Too many PDF uploads in a short time. Please wait a few minutes and try again.' }, 429);
    }

    const formData = await c.req.formData().catch(() => null);
    const file = formData?.get('file');
    if (!(file instanceof File)) {
        return c.json({ error: 'Please choose a PDF file to upload.' }, 400);
    }

    const looksLikePdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!looksLikePdf) {
        return c.json({ error: 'Only PDF files are supported.' }, 400);
    }
    if (file.size <= 0 || file.size > MAX_PDF_BYTES) {
        return c.json({ error: 'PDF must be smaller than 20 MB.' }, 400);
    }

    const buffer = await file.arrayBuffer();
    if (!isPdfMagicBytes(buffer)) {
        return c.json({ error: 'This file does not appear to be a valid PDF document.' }, 400);
    }

    const { displayName, slug } = sanitizePdfFilename(file.name);
    const key = `forum/docs/${user.id}/${crypto.randomUUID()}-${slug}.pdf`;
    await c.env.BUCKET.put(key, buffer, {
        httpMetadata: { contentType: 'application/pdf' },
        customMetadata: { originalFilename: displayName },
    });

    return c.json({ key, url: `/api/media/${key}`, filename: displayName }, 201);
});

mediaRoutes.get('/media/*', requireAuth(), requireMember(), async (c) => {
    const parsedUrl = new URL(c.req.url);
    const urlPath = parsedUrl.pathname;
    const prefix = '/api/media/';
    const key = decodeURIComponent(urlPath.startsWith(prefix) ? urlPath.slice(prefix.length) : '');
    if (!key.startsWith('forum/') || key.includes('..') || key.includes('\\')) {
        return c.json({ error: 'Not found' }, 404);
    }

    const object = await c.env.BUCKET.get(key);
    if (!object) return c.json({ error: 'Not found' }, 404);

    const contentType = object.httpMetadata?.contentType ?? 'application/octet-stream';
    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('Cache-Control', 'private, max-age=3600');
    headers.set('X-Content-Type-Options', 'nosniff');
    if (object.httpEtag) headers.set('ETag', object.httpEtag);

    if (contentType === 'application/pdf' || key.toLowerCase().endsWith('.pdf')) {
        const filename = (object.customMetadata?.originalFilename || key.split('/').pop() || 'document.pdf')
            .replace(/[\r\n"]/g, '');
        const disposition = parsedUrl.searchParams.get('download') === '1' ? 'attachment' : 'inline';
        headers.set('Content-Disposition', `${disposition}; filename="${filename}"`);
        // Prevent any PDF content from executing in the app's origin.
        headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
    }

    return new Response(object.body, { headers });
});

export default mediaRoutes;
