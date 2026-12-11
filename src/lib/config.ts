// App identity defaults. Admin-editable values live in the settings table (see src/lib/settings.ts);
// these are only fallbacks until an admin saves Settings. scripts/init-project.ts rewrites them.
export const APP_SLUG = 'fwtech_forum';
export const DEFAULT_SITE_NAME = 'Fort Worth Tech';
export const DEFAULT_ADMIN_EMAIL = 'fwtech@d11cloud.com';
export const DEFAULT_OPEN_SIGNUP = false;
export const DEFAULT_FORUM_WELCOME = 'Independent community forum for lifelong learners in Fort Worth.';
export const DEFAULT_MAX_IMAGE_SIZE_MB = 5;

export const SETTING_KEYS = {
    siteName: 'site_name',
    adminEmail: 'admin_email',
    openSignup: 'open_signup',
    forumWelcome: 'forum_welcome',
    maxImageSizeMb: 'max_image_size_mb',
} as const;
