CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`icon` text DEFAULT 'message-square' NOT NULL,
	`color_token` text DEFAULT 'accent' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_categories_slug_unique` ON `categories` (`slug`);--> statement-breakpoint
CREATE INDEX `idx_categories_sort` ON `categories` (`is_archived`,`sort_order`);--> statement-breakpoint
CREATE TABLE `post_likes` (
	`post_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`created_at` integer,
	PRIMARY KEY(`post_id`, `user_id`),
	FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_post_likes_user` ON `post_likes` (`user_id`);--> statement-breakpoint
CREATE TABLE `posts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`topic_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`body_markdown` text NOT NULL,
	`image_key` text,
	`is_opening_post` integer DEFAULT false NOT NULL,
	`is_hidden` integer DEFAULT false NOT NULL,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_posts_topic_created` ON `posts` (`topic_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_posts_user` ON `posts` (`user_id`);--> statement-breakpoint
CREATE TABLE `topic_reads` (
	`user_id` integer NOT NULL,
	`topic_id` integer NOT NULL,
	`last_read_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `topic_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_topic_reads_topic` ON `topic_reads` (`topic_id`);--> statement-breakpoint
CREATE TABLE `topics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`title` text NOT NULL,
	`body_preview` text DEFAULT '' NOT NULL,
	`is_pinned` integer DEFAULT false NOT NULL,
	`is_locked` integer DEFAULT false NOT NULL,
	`is_hidden` integer DEFAULT false NOT NULL,
	`reply_count` integer DEFAULT 0 NOT NULL,
	`like_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer,
	`last_post_at` integer,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_topics_category_last_post` ON `topics` (`category_id`,`is_hidden`,`is_pinned`,`last_post_at`);--> statement-breakpoint
CREATE INDEX `idx_topics_last_post` ON `topics` (`is_hidden`,`is_pinned`,`last_post_at`);--> statement-breakpoint
CREATE INDEX `idx_topics_user` ON `topics` (`user_id`);--> statement-breakpoint
INSERT OR IGNORE INTO `categories` (`slug`, `name`, `description`, `icon`, `color_token`, `sort_order`, `is_archived`, `created_at`) VALUES
  ('lecture-follow-ups', 'Lecture Follow-Ups', 'Slides, links, and Q&A from recent talks.', 'presentation', 'accent', 1, 0, unixepoch()),
  ('everyday-tech', 'Everyday Tech', 'Wi-Fi, backups, phones, printers, Windows & Mac.', 'laptop', 'accent', 2, 0, unixepoch()),
  ('privacy-security', 'Privacy & Security', 'Scams, password managers, 2FA, and practical AI.', 'shield', 'success', 3, 0, unixepoch()),
  ('show-and-tell', 'Show & Tell', 'Introductions and projects people are tinkering with.', 'lightbulb', 'warning', 4, 0, unixepoch());