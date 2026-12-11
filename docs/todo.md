# TODO


# Login / Registration Page
- Need a clear UI to register vs login users
- need way for new users to register
- enter the email
- enter full name
- enter invite code


# Admin
- Manage users

Here are the practical controls worth building or turning on before opening the doors:
1. Access & Onboarding Controls
•	Entry gating (join code or invite/approval): Because you are sharing a URL or QR code for presentation attendees, a short shared join code or session-specific code keeps random web crawlers and drive-by signups out while letting legitimate attendees in quickly. Keep a way to rotate or retire a slide code once a talk wraps.
•	Magic link / session hygiene: Since you already support magic links and login links, enforce short expiration windows on one-time links and give yourself an easy way to revoke sessions (Force Logout) or pause accounts (Suspend) without permanently deleting a member's history.
•	Privacy & indexing defaults: If the forum is meant for lecture attendees rather than public search traffic, set noindex headers on member/discussion routes and decide upfront whether member names and emails are visible to other members or only to admins.
2. Anti-Spam & Abuse Guardrails
•	Basic rate limits: Cap how fast a single IP or account can register, request magic links, or publish new threads/replies. Even a small community can hit a runaway script or accidental double-submit.
•	Link & media constraints for new members: Spammers almost always test new accounts with external links or image uploads. Consider requiring a new member's first post (or first post containing external links) to go into a pending queue, or restrict file/image uploads until an account is verified/active.
•	Honeypot or challenge on registration: Keep the UI friction low for attendees, but include an invisible form honeypot or lightweight challenge on signup so automated bots trip immediately.
3. Content & Moderation Controls
•	Edit & delete windows (plus soft deletes): Let members edit or delete their own posts for a short window (or anytime with an "edited" marker), while storing soft deletes rather than hard erasures so you can restore accidental deletions or audit issues.
•	Thread & post moderation actions: Make sure you can lock off-topic or resolved threads, move posts between categories, pin key announcements or FAQs, and hide/remove individual posts cleanly.
•	Member reporting flag: A simple "Report to moderator" button on posts gives quiet members a low-friction way to flag spam or off-base replies without starting a public argument.
4. Lightweight Governance & Ops
•	A short, plain-English ground rule: Five to seven bullet points covering stay-on-topic expectations, no cold promotion/spam, respectful disagreement, and how to reach you—linked right in the footer or signup screen.
•	Clear state definitions for account actions: Document for yourself what Suspend (temporary pause, keeps history) vs. Remove Membership (revokes access) does to a user's existing posts and active sessions.





