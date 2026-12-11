import { Hono } from 'hono';
import auth from './routes/auth';
import account from './routes/account';
import settingsRoutes from './routes/settings';
import noticesRoutes from './routes/notices';
import notificationRoutes from './routes/notifications';
import forumRoutes from './routes/forum';
import mediaRoutes from './routes/media';
import adminUsers from './routes/admin/users';
import adminAccessRequests from './routes/admin/access-requests';
import adminInviteCodes from './routes/admin/invite-codes';
import adminNotices from './routes/admin/notices';
import adminCategories from './routes/admin/categories';
import adminLogs from './routes/admin/logs';
import adminStatus from './routes/admin/status';
import { sameOriginOnly, securityHeaders } from './middleware/security';
import type { AppEnv } from './middleware/auth';

const app = new Hono<AppEnv>();

app.use('*', securityHeaders());
// Add server-to-server webhook paths here (they authenticate by signature, not cookies).
app.use('/api/*', sameOriginOnly([]));

app.get('/api/health', (c) => c.json({ status: 'ok' }));

app.route('/api', auth);
app.route('/api', account);
app.route('/api', settingsRoutes);
app.route('/api', noticesRoutes);
app.route('/api', notificationRoutes);
app.route('/api', forumRoutes);
app.route('/api', mediaRoutes);
app.route('/api/admin', adminUsers);
app.route('/api/admin', adminAccessRequests);
app.route('/api/admin', adminInviteCodes);
app.route('/api/admin', adminNotices);
app.route('/api/admin', adminCategories);
app.route('/api/admin', adminLogs);
app.route('/api/admin', adminStatus);

// Feature modules: create src/routes/<feature>.ts and mount it here.

app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

app.onError((error, c) => {
    console.error('[unhandled]', c.req.method, new URL(c.req.url).pathname, error);
    return c.json({ error: 'Something went wrong. Please try again.' }, 500);
});

// Everything else is the Vue SPA (wrangler "assets" with not_found_handling: single-page-application).
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
