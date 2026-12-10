CREATE TABLE `invite_code_redemptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`invite_code_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`redeemed_at` integer,
	FOREIGN KEY (`invite_code_id`) REFERENCES `invite_codes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_invite_code_redemptions_code_user_unique` ON `invite_code_redemptions` (`invite_code_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `idx_invite_code_redemptions_code` ON `invite_code_redemptions` (`invite_code_id`);--> statement-breakpoint
CREATE INDEX `idx_invite_code_redemptions_user` ON `invite_code_redemptions` (`user_id`);--> statement-breakpoint
CREATE TABLE `invite_codes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`label` text,
	`max_uses` integer,
	`uses_count` integer DEFAULT 0 NOT NULL,
	`expires_at` integer,
	`is_active` integer DEFAULT true NOT NULL,
	`created_by_user_id` integer,
	`created_at` integer,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_invite_codes_code_unique` ON `invite_codes` (`code`);--> statement-breakpoint
ALTER TABLE `users` ADD `full_name` text;