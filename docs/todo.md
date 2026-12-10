# TODO

# UI Look and Feel
- see example design
- /docs/assets/example_design.png

# Login
- set rolling 30 day session expiration

# Accounts
- add Full Name field to account creation
- add invite code field to account creation
- edit profile to include Full Name
- edit profile to include Display Name, default to Full Name
- manage invite code on admin settings
Real names from day one: Every post and reply automatically displays "Posted by Jane Smith" instead of jsmith84@gmail.com (which also keeps members' email addresses private from other users on the forum).
•	Easy to edit later: Add a simple Display Name field in their account settings (the dropdown under parkdn@gmail.com in your header) in case someone wants to adjust how their name appears (e.g., Robert Miller vs. Bob M.).
Quick D1 Schema Note
In your users table, store full_name (or display_name) as a required TEXT NOT NULL column for new signups, and use it everywhere in the UI (topic cards, reply headers, and the top-right profile menu) while keeping email visible only to the user themselves and Admin.

# Invite Codes
- Allow me to create multiple invite codes
- Track usage of each invite code (who used it and when)

# Home Page
- Card to enter Forum
- Card to show notices
- Card to show blog posts (phase 2)
-

# Admin
- Manage notices
- Manage invite codes
- Manage users
- Manage blog posts (phase 2)
- Manage forum settings
- Manage forum categories

# Add favicon
- copy from /docs/assets/fwtech_favicon.png
-

# Phase 1 - Forum
- Implement forum categories
- Implement forum threads
- Implement forum replies
- Implement forum notifications
- Implement forum search
- Implement forum user mentions
- Implement forum user profiles
- Implement forum user settings

# Phase 2 - Blog 
- Copy from Lumin project
