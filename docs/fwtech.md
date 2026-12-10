# an independent forum site hosted on Cloudflare workers with d1 and r2
- not to be used as part of Wolfdrive

# Overview

- base on parkhillfw.org UI, color scheme and overall design language
- use bun as the JavaScript runtime for server-side logic
- cloudflare workers as the serverless platform for handling HTTP requests and routing
- hono for routing and middleware
- vite for frontend build tooling
- vue for the frontend framework
- tailwindcss for styling
- mobile first design

# Permissions
- user: can create topics, reply to topics, react to posts, and upload images
- admin: can manage categories, moderate posts, and manage users
- moderator: can moderate posts and manage users




# Discussion

Building a custom, lightweight forum on Cloudflare Workers, D1, and R2 is a great move here. Discourse brings a decade of enterprise features—trust levels, badges, complex moderation queues, and dense settings—that feel heavy when all you want is a clean room for 20 neighbors and lecture attendees to trade notes.

For a retired lifelong-learning group, a forum wins easily. Nobody feels pressured to answer right away, people who travel for two weeks don't come back to 400 unread chat bubbles, and every discussion stays neatly labeled.

The Minimum Viable Forum (The Basics You Actually Need)

If you build this with your Worker + D1 + R2 stack, you can strip away 90% of traditional forum bloat and keep just six core pieces:

1. Passwordless Email Login: • A member enters their email, receives a 6-digit PIN or a 1-click magic link, and gets a long-lived session cookie (HttpOnly, 30–60 days). No passwords to forget or reset. • Keep an approved or invited flag on the users table (plus an optional join code from your lecture slide) so bots and random scrapers stay out.

2. 3 to 4 Fixed Categories (Discussion Groups): • Don't let users invent categories—hardcode or seed a small list so the front page never looks empty: • Lecture Follow-Ups (slides, links, Q&A from your talks) • Everyday Tech & Troubleshooting (Wi-Fi, backups, phones, Windows/Mac) • Privacy, Security & AI (scams, password managers, practical AI) • Show & Tell / Introductions (what people are tinkering with)

3. Topics & Flat Replies (No Deep Nesting): • A Topic has a title, category, author, timestamp, and opening post. • Replies sit in a single flat chronological list underneath—just like Discourse or a clean email thread. Avoid Reddit-style nested reply trees; flat threads are dramatically easier to read on phones and tablets and simpler to query in D1.

4. "Latest Activity" Sorting & Unread Indicators: • Sort the home page by last_post_at DESC so any topic with a new reply bumps to the top. • Store a simple last_read_at timestamp per (user_id, topic_id) in D1 so you can show a clean "New" pill next to unread threads.

5. Thumbs-Up Reactions & Image Uploads (R2): • A single post_likes (post_id, user_id) table gives you a clean 👍 counter so members can acknowledge a helpful answer without posting a "+1" reply. • A single "Attach screenshot/photo" button uploads images directly to R2 (useful when someone wants to show a weird error dialog or settings screen).

6. Optional Email Digest / Reply Notifications: • Since older adults check email reliably, a simple toggle ("Email me when someone replies to my topic") or a weekly summary keeps quiet groups alive without requiring people to remember to visit the site.

Clean D1 Schema Sketch

You only need five tables in D1 to run the whole thing:

• users (id, email, display_name, role, is_active, created_at)
• auth_tokens (token_hash, email, code, expires_at)
• categories (id, slug, name, description, sort_order)
• topics (id, category_id, user_id, title, is_pinned, created_at, last_post_at)
• posts (id, topic_id, user_id, body_markdown, image_key, created_at, updated_at)
• post_likes (post_id, user_id, created_at — composite primary key)

