CREATE TABLE `notices` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`body_markdown` text NOT NULL,
	`is_pinned` integer DEFAULT false NOT NULL,
	`is_published` integer DEFAULT true NOT NULL,
	`expires_at` integer,
	`author_user_id` integer,
	`created_at` integer,
	`updated_at` integer,
	FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_notices_published_pinned` ON `notices` (`is_published`,`is_pinned`,`created_at`);