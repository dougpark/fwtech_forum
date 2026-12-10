# Fort Worth Tech Forum — Implementation Plan

## Goal
Build a calm, accessible, mobile-first, members-only discussion forum for a small Fort Worth community of mostly retired lifelong learners (`fwtech.d11cloud.com`), matching the visual direction in [example_design.png](./assets/example_design.png) and the feature list in [todo.md](./todo.md).

### Design Principles for This Community
- **Senior-friendly legibility & clarity**: high-contrast semantic theme tokens (`fwtech-light` / `fwtech-dark`), ≥16px inputs on mobile, generous tap targets (`min-h-11`), plain-English labels, and simple formatting tools (no raw Markdown intimidation required).
- **Real names & email privacy**: every post, reply, mention, profile, and header menu displays `display_name` (defaulting to `full_name`). Email addresses are only visible to the user themselves and Admins.
- **Calm, flat discussions**: chronological threads with clear unread ("New") indicators and gentle notifications—no real-time chat pressure or enterprise clutter.

---

## Phased Delivery Roadmap

### Milestone 1: Branding, Session Policy, Accounts & Invite Codes
*Foundation changes to auth, user identity, onboarding, and site branding.*

1. **Favicon & Branding**
   - Generate/copy favicon set from `docs/assets/fwtech_favicon.png` into `public/favicon/` (`favicon.ico`, `favicon-96x96.png`, `apple-touch-icon.png`, etc.) and verify `index.html` and `public/favicon/site.webmanifest`.
2. **Rolling 30-Day Sessions**
   - Update `src/lib/auth.ts` from 400-day sessions to rolling 30-day sessions (`SESSION_DAYS = 30`, `SESSION_RENEW_THRESHOLD_DAYS = 15` so active members stay signed in seamlessly while idle sessions expire after 30 days).
   - Update auth/session tests to cover 30-day expiry and rolling renewal.
3. **Full Name, Display Name & Email Privacy**
   - **Schema (`src/db/schema.ts`)**: add `full_name` (`TEXT`) to `users` (required on new signups/onboarding; nullable in SQLite migration for existing rows with a prompt/fallback). Default `display_name` to `full_name` whenever a user is created or approved.
   - **API & UI**:
     - Update `/api/auth/me` and `/api/account/profile` to read/update both `fullName` and `displayName` (if `displayName` is left blank on save, default it to `fullName`).
     - Update the top-right profile menu and `My Account` panel in `src/App.vue` to show `displayName` (never email in public/forum contexts) and let members edit both Full Name and Display Name.
     - Audit all member-facing API payloads to ensure `email` is never returned for other users.
4. **Multiple Invite Codes & Usage Tracking**
   - **Schema (`src/db/schema.ts`)**:
     - `invite_codes`: `id`, `code` (unique, normalized uppercase), `label`, `max_uses` (nullable = unlimited), `uses_count` (default 0), `expires_at` (nullable), `is_active` (boolean, default true), `created_by_user_id`, `created_at`.
     - `invite_code_redemptions`: `id`, `invite_code_id`, `user_id`, `redeemed_at` (unique index on `(invite_code_id, user_id)`).
     - Add `'invite_codes'` to `ACTIVITY_LOG_CATEGORIES`.
   - **Onboarding (`AccessRequestView.vue` + `src/routes/auth.ts`)**:
     - Require **Full Name** and add an optional **Invite Code** field.
     - If a valid, active, non-expired invite code (with remaining uses) is entered: atomically increment `uses_count`, insert into `invite_code_redemptions`, set `users.fullName`, `users.displayName = fullName`, `users.isMember = true`, log activity, and route straight to `/home`.
     - If no invite code is entered: fall back to the existing `access_requests` admin-review flow (copying `fullName` and defaulting `displayName` upon approval).
   - **Admin UI (`src/views/AdminInviteCodesView.vue` + `src/routes/admin/invite-codes.ts`)**:
     - Create multiple invite codes (custom or auto-generated), set label/max uses/expiration, toggle active/inactive, and inspect redemption history (who used each code and when).
   - **Admin Users (`AdminLoginUsersView.vue`)**:
     - Display `fullName` and `displayName` alongside email, and allow admins to edit a member's Full Name / Display Name.

**Acceptance Criteria (Milestone 1)**
- Browser tab and Apple touch icon display the Fort Worth Tech favicon.
- New sessions expire 30 days after issuance and roll forward when used within the renewal window.
- A new user entering Full Name + valid invite code is immediately approved, appears under their Display Name, and their redemption is recorded with timestamp in Admin Invite Codes.
- Editing Full Name / Display Name in My Account updates the header and all authored content; other members never see a user's email address.

---

### Milestone 2: Home Page Hub & Community Notices
*Transform `/home` into a welcoming community dashboard with admin-managed notices.*

1. **Notices Backend & Admin UI**
   - **Schema (`src/db/schema.ts`)**:
     - `notices`: `id`, `title`, `body_markdown`, `is_pinned`, `is_published`, `expires_at` (nullable), `author_user_id`, `created_at`, `updated_at`.
     - Add `'notices'` to `ACTIVITY_LOG_CATEGORIES`.
   - **Routes**:
     - Member-facing `GET /api/notices` (returns active, published, non-expired notices ordered by `is_pinned DESC, created_at DESC`).
     - Admin-facing `src/routes/admin/notices.ts` (`GET/POST/PUT/DELETE /api/admin/notices`) with per-route `requireAuth()` + `requireAdmin()`.
   - **Admin UI (`src/views/AdminNoticesView.vue`)**:
     - Registered in `src/views/AdminView.vue`; allows creating, editing, pinning, publishing/unpublishing, setting optional expiry, and deleting notices.
2. **Home Page (`src/views/HomeView.vue`)**
   - **Enter Forum** card: primary entry into `/forum` with quick summary (e.g., unread count / latest activity timestamp).
   - **Notices** card: renders active community notices clearly (with pinned indicator and date).
   - **Blog Posts** card: deferred to Phase 2 (omitted or behind a Phase 2 feature flag so there are no dead links).
   - Keep a clean link to **Help & Guides**.

**Acceptance Criteria (Milestone 2)**
- Admins can publish, pin, edit, expire, and delete notices; active notices appear immediately on `/home` for members.
- `/home` provides a clear, mobile-friendly entry card to `/forum` and displays notices cleanly on both desktop and mobile.

---

### Milestone 3: Phase 1 Forum Core (Categories, Threads, Replies & Look-and-Feel)
*Core discussion experience matching [example_design.png](./assets/example_design.png).*

1. **Forum Schema (`src/db/schema.ts`)**
   - `categories`: `id`, `slug` (unique), `name`, `description`, `icon`, `color_token`, `sort_order`, `is_archived`, `created_at`.
     - Seed initial 4 categories: **Lecture Follow-Ups**, **Everyday Tech**, **Privacy & Security**, **Show & Tell**.
   - `topics`: `id`, `category_id`, `user_id`, `title`, `is_pinned`, `is_locked`, `is_hidden`, `reply_count` (denormalized, default 0), `like_count` (denormalized, default 0), `created_at`, `last_post_at`.
   - `posts`: `id`, `topic_id`, `user_id`, `body_markdown`, `image_key`, `is_opening_post`, `is_hidden`, `created_at`, `updated_at`.
   - `post_likes`: composite PK `(post_id, user_id)`, `created_at`.
   - `topic_reads`: composite PK `(user_id, topic_id)`, `last_read_at`.
   - Add `'forum'` to `ACTIVITY_LOG_CATEGORIES`.
2. **Forum API (`src/routes/forum.ts` + `src/routes/media.ts`)**
   - All endpoints guarded with `requireAuth()` + `requireMember()` (and `requireModerator()`/`requireAdmin()` for moderation).
   - `GET /api/forum/categories` — active categories with topic counts.
   - `GET /api/forum/topics` — supports `category` (slug), `tab` (`latest` | `top` | `unread`), `sort` (`activity` | `newest` | `likes`), cursor/page pagination; returns author `displayName`, category badge, excerpt, reply count, like count, `isUnread`, `isPinned`, `isLocked`.
   - `POST /api/forum/topics` — creates topic + opening post in a transaction/batch, sets `last_post_at`, marks read for author.
   - `GET /api/forum/topics/:id` — returns topic metadata + chronological posts with author `displayName`, like counts, `likedByMe`, and upserts `topic_reads`.
   - `POST /api/forum/topics/:id/replies` — rejects if locked; creates reply, increments `reply_count`, updates `last_post_at`.
   - `PUT /api/forum/posts/:id` & `DELETE /api/forum/posts/:id` — author can edit/soft-hide own post; Moderator/Admin can edit/hide any post.
   - `POST /api/forum/posts/:id/like` — toggles thumbs-up in `post_likes` and updates `like_count`.
   - `POST /api/forum/topics/:id/moderate` — Moderator/Admin pin, lock, hide, or move category (all logged to `activity_logs`).
   - **R2 Image Attachments (`src/routes/media.ts`)**: authenticated upload (`POST /api/media/upload`, validated image MIME types & size cap) stored in `c.env.BUCKET` and served via authenticated `GET /api/media/:key`.
3. **Forum UI (`src/views/ForumView.vue`, `src/views/TopicView.vue`, `src/components/forum/*`)**
   - **Layout matching `example_design.png`**:
     - Desktop two-column shell: left sidebar (`All Discussions` + category list with counts + bottom "Help & Guides" card) and main topic list column.
     - Mobile: horizontal category `FilterChip` bar, stacked cards, sticky bottom navigation (Home, Forum, Help, Admin).
     - Header/toolbar: search bar, `+ New Topic` primary button, notification bell, profile menu.
     - Main header: active category title, `Latest | Top | Unread | Categories` segmented tabs, `Sort by: Activity` selector.
     - Topic cards (`rounded-xl`, `bg-surface`, `border-theme-border`): pin icon, bold title, category badge, `New` pill when unread, `Started by <Display Name> · <relative time> · <excerpt>`, thumbs-up pill + reply count.
   - **Topic View (`/forum/topics/:id`)**:
     - Opening post + flat chronological replies, thumbs-up toggle button, R2 image preview/lightbox, moderator controls (Pin / Lock / Hide / Move), and inline reply composer with simple formatting buttons (Bold, Italic, Link, Image upload).
   - **New Topic Modal / View**:
     - Category picker, title, body composer, optional image attachment.
4. **Admin Category & Forum Settings Management**
   - `src/views/AdminCategoriesView.vue` + `src/routes/admin/categories.ts`: create, edit, reorder (`sort_order`), archive/restore categories.
   - Extend `src/views/AdminSettingsView.vue` + `src/routes/settings.ts` (whitelisted `settings` keys): forum welcome blurb, max image upload size MB, default digest/notification settings.

**Acceptance Criteria (Milestone 3)**
- Forum list matches the layout, hierarchy, and calm aesthetic of `example_design.png` on desktop and adapts cleanly to mobile.
- Members can browse by category, switch between `Latest`, `Top`, `Unread`, and `Categories`, create topics, post replies, upload images, and toggle thumbs-up reactions.
- Unread `"New"` pills clear once a member opens a topic and reappear when new replies arrive.
- Moderators/Admins can pin, lock, hide, and recategorize topics, with all actions recorded in `activity_logs`.

---

### Milestone 4: Search, Mentions, Notifications, Member Profiles & User Settings
*Complete the remaining Phase 1 Forum features from [todo.md](./todo.md).*

1. **Forum Search**
   - Top-bar search input (`Search topics, posts, or members...`) navigating to `/forum?q=...` (or `/forum/search`).
   - Backend endpoint `GET /api/forum/search?q=&category=` using D1 FTS5 (or indexed SQLite search if FTS5 triggers are kept lightweight) across topic titles, post bodies, and member `displayName`s (excluding hidden posts/topics and never searching emails).
2. **User Mentions (`@Name`)**
   - **Schema**: `post_mentions` (`post_id`, `mentioned_user_id`, `created_at` — composite PK).
   - **Composer**: typing `@` opens an accessible member autocomplete menu (`GET /api/forum/members/search?q=`) returning `{ id, displayName }` only.
   - **Parsing & Rendering**: store stable mention tokens (e.g., `@[Jane Smith](user:42)`) so renames don't break links; render as clickable chips linking to the member's profile.
3. **Forum Notifications**
   - **Schema**: `notifications` (`id`, `user_id`, `actor_user_id`, `type` [`reply` | `mention` | `like`], `topic_id`, `post_id`, `is_read`, `created_at`).
   - **Triggers**:
     - Reply to a topic notifies the topic author (and optionally prior participants who opted in), excluding self.
     - `@mention` in a topic or reply notifies the mentioned member (excluding self).
     - Optional email delivery via Cloudflare Email (`c.env.EMAIL`) honoring user preferences.
   - **UI**:
     - Top-bar bell icon with unread indicator dot/count (`GET /api/notifications/unread-count`).
     - Notification popover + `/notifications` view with "Mark all read" and direct links to the relevant topic/post.
4. **Member Profiles (`/members/:id`)**
   - Public-to-members profile page showing: Display Name, member-since date, optional short bio/interests, topics started, and recent replies.
   - Strictly omits email address and admin-only metadata.
5. **Forum User Settings (`/settings` or tabbed My Account)**
   - Consolidates member preferences into a clear, senior-friendly settings view:
     - **Profile**: Full Name, Display Name (defaults to Full Name), optional short bio.
     - **Notifications**: toggles for in-app/email notifications on topic replies and `@mentions` (stored in a `user_preferences` JSON column or `user_settings` table).
     - **Sign-in & Appearance**: existing alias sign-in emails and color theme picker.

**Acceptance Criteria (Milestone 4)**
- Searching returns matching topics, replies, and members without leaking hidden content or email addresses.
- Typing `@` in a composer suggests approved members by Display Name, renders a clickable profile link in the posted content, and triggers a notification.
- Bell icon displays unread status; clicking a notification marks it read and opens the target topic/post.
- Clicking any author's name opens their profile with their Display Name, join date, bio, and recent forum activity (no email).
- Notification preferences persist and govern email notifications.

---

### Phase 2 (Deferred): Blog
*Explicitly deferred until Phase 1 Forum is live and validated with members.*
- Port blog schema, routes, reader view, Home page Blog Posts card, and Admin Blog Posts manager from the **Lumin** project.
- Keep `HomeView.vue` and `AdminView.vue` cleanly extensible so Phase 2 plugs in without refactoring Phase 1.

---

## Explicitly Out of Scope
- Deeply nested Reddit-style reply trees (flat chronological replies only).
- Member-created categories (categories remain Admin-curated).
- Gamification, badges, trust levels, or complex moderation queues.
- Real-time WebSocket chat, presence dots, or typing indicators.
- OAuth / social logins (passwordless magic link + 6-digit code only).
- AI Help Chat / Vectorize RAG or Stripe payments.
- Any integration with Wolfdrive.

---

## Verification & Rollout Strategy
- **Migrations**: additive Drizzle migrations per milestone via `bun run db:generate --name <x>` and `bun run db:migrate:local`, committing `migrations/` including `meta/`.
- **Automated tests**: `bun test` covering session 30-day rolling expiry, invite code redemption/limits/tracking, role guards (member vs. moderator vs. admin), email privacy in forum responses, topic/reply/like/unread state, mentions, notifications, and search.
- **Build & typecheck**: `bun run check` (typecheck + tests + Vite build) at the end of every milestone.
- **Manual UX check**: verify desktop and mobile viewports (≥16px inputs, touch targets, long titles/names, light and dark themes) against `example_design.png`.
