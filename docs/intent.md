# Fort Worth Tech Intent

An independent, lightweight Fort Worth discussion forum for curious minds and lifelong learners—neighbors and lecture attendees trading practical notes, asking follow-up questions, and exploring everyday technology at their own pace.

- Hosted independently on Cloudflare Workers, D1, R2, and Email (`fwtech.d11cloud.com`).
- Not part of Wolfdrive.

## Purpose
Give a small, curated group of lifelong learners a calm, ad-free, mobile-first place to continue conversations after lectures and help each other with practical digital life—without Discourse's enterprise bloat or real-time chat pressure.

## Users & roles
- **Guest**: signed in with a verified email, not yet approved; can only submit an access request.
- **Member** (`is_member`): approved user; can browse categories, create topics, reply to topics, react (thumbs-up) to posts, and upload images/screenshots to R2.
- **Moderator** (`is_editor` in starter schema, extended for moderation): can moderate posts (edit/hide/pin/lock) and manage users, plus Admin Status and Log Viewer.
- **Admin** (`is_admin`): can manage categories, moderate posts, manage users/permissions, and update site settings.
- **Owner** (`is_owner`): everything, including managing other Owners.

## Core entities
Existing platform tables in `src/db/schema.ts`:
- `users`, `user_login_emails`, `auth_tokens`, `sessions`, `access_requests`, `settings`, `activity_logs`

Planned forum tables to add to `src/db/schema.ts`:
- `categories` (`id`, `slug`, `name`, `description`, `sort_order`) — 4 fixed discussion groups:
  1. Lecture Follow-Ups (slides, links, Q&A from talks)
  2. Everyday Tech & Troubleshooting (Wi-Fi, backups, phones, Windows/Mac)
  3. Privacy, Security & AI (scams, password managers, practical AI)
  4. Show & Tell / Introductions (what people are tinkering with)
- `topics` (`id`, `category_id`, `user_id`, `title`, `is_pinned`, `is_locked`, `created_at`, `last_post_at`)
- `posts` (`id`, `topic_id`, `user_id`, `body_markdown`, `image_key`, `created_at`, `updated_at`)
- `post_likes` (`post_id`, `user_id`, `created_at` — composite PK)
- `topic_reads` (`user_id`, `topic_id`, `last_read_at` — composite PK for "New" unread pills)

## Screens
Mobile-first, using the Fort Worth Tech slate/teal palette (`fwtech-light` / `fwtech-dark` in `src/style.css`):
- **Sign in / Verify**: passwordless magic link + 6-digit code with long-lived rolling session cookie.
- **Home / Latest Activity**: topics sorted by `last_post_at DESC`, category filter chips, "New" unread indicators, and a clear "New Topic" button.
- **Topic View**: opening post + flat chronological list of replies, thumbs-up reaction counter, and inline reply composer with R2 image upload.
- **Account / Preferences**: display name, alias sign-in emails, color theme picker, and optional email notification/digest toggle.
- **Admin Area**: user management, access requests, category management, moderation logs, and site settings.

## Explicitly out of scope
- Deeply nested Reddit-style reply trees (flat chronological threads only).
- User-created categories (categories are curated/managed by admins).
- Discourse-style trust levels, badges, gamification, or complex moderation queues.
- Real-time chat, presence indicators, or typing indicators.
- OAuth / social logins (passwordless email magic link + 6-digit code only).
- AI Help Chat / Vectorize RAG (not included in initial setup).
- Payments / Stripe subscriptions.
- Any integration with Wolfdrive.

## Open questions
- Optional lecture join code for self-approval vs. manual admin approval of access requests.
- Weekly email digest cadence and reply-notification defaults.
