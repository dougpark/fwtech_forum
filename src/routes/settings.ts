import { Hono } from 'hono';
import { getDb, getSiteSettings, isValidEmail, logActivity } from '../lib/context';
import { SETTING_KEYS } from '../lib/config';
import { setSetting } from '../lib/settings';
import { requireAdmin, requireAuth, type AppEnv } from '../middleware/auth';

const settingsRoutes = new Hono<AppEnv>();

// Public, unauthenticated: the site name is used in the navbar and login screen before sign-in.
settingsRoutes.get('/settings', async (c) => {
    const { siteName, forumWelcome, maxImageSizeMb } = await getSiteSettings(getDb(c));
    return c.json({ siteName, forumWelcome, maxImageSizeMb });
});

settingsRoutes.get('/admin/settings', requireAuth(), requireAdmin(), async (c) => {
    return c.json(await getSiteSettings(getDb(c)));
});

settingsRoutes.put('/admin/settings', requireAuth(), requireAdmin(), async (c) => {
    const db = getDb(c);
    const actor = c.get('user');
    const body = await c.req.json<{
        adminEmail?: string;
        siteName?: string;
        openSignup?: boolean;
        forumWelcome?: string;
        maxImageSizeMb?: number;
    }>().catch(() => ({} as {
        adminEmail?: string;
        siteName?: string;
        openSignup?: boolean;
        forumWelcome?: string;
        maxImageSizeMb?: number;
    }));
    const changed: Record<string, unknown> = {};

    if (body.adminEmail !== undefined) {
        const adminEmail = body.adminEmail.trim();
        if (!isValidEmail(adminEmail)) return c.json({ error: 'Enter a valid admin email address.' }, 400);
        changed.adminEmail = adminEmail;
    }
    if (body.siteName !== undefined) {
        const siteName = body.siteName.trim();
        if (!siteName) return c.json({ error: 'Enter a site name.' }, 400);
        changed.siteName = siteName;
    }
    if (body.openSignup !== undefined) {
        if (typeof body.openSignup !== 'boolean') return c.json({ error: 'Open sign-up must be on or off.' }, 400);
        changed.openSignup = body.openSignup;
    }
    if (body.forumWelcome !== undefined) {
        const forumWelcome = body.forumWelcome.trim().slice(0, 300);
        if (!forumWelcome) return c.json({ error: 'Enter a forum welcome blurb.' }, 400);
        changed.forumWelcome = forumWelcome;
    }
    if (body.maxImageSizeMb !== undefined) {
        const size = Number(body.maxImageSizeMb);
        if (!Number.isInteger(size) || size < 1 || size > 20) {
            return c.json({ error: 'Max image upload size must be between 1 and 20 MB.' }, 400);
        }
        changed.maxImageSizeMb = size;
    }

    // Validate everything first so a bad field never leaves a half-applied update.
    if (changed.adminEmail !== undefined) await setSetting(db, SETTING_KEYS.adminEmail, changed.adminEmail, actor.id);
    if (changed.siteName !== undefined) await setSetting(db, SETTING_KEYS.siteName, changed.siteName, actor.id);
    if (changed.openSignup !== undefined) await setSetting(db, SETTING_KEYS.openSignup, changed.openSignup, actor.id);
    if (changed.forumWelcome !== undefined) await setSetting(db, SETTING_KEYS.forumWelcome, changed.forumWelcome, actor.id);
    if (changed.maxImageSizeMb !== undefined) await setSetting(db, SETTING_KEYS.maxImageSizeMb, changed.maxImageSizeMb, actor.id);
    if (Object.keys(changed).length) {
        await logActivity(db, { category: 'settings', action: 'settings_updated', actorUserId: actor.id, details: changed });
    }

    return c.json(await getSiteSettings(db));
});

export default settingsRoutes;
