# TODO


# Admin
- Manage users



Here are the practical controls worth building or turning on before opening the doors:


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






