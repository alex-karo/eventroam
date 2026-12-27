CREATE TABLE `feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`type` text NOT NULL,
	`site` text NOT NULL,
	`event_id` text,
	`edition_id` text,
	`event_name` text,
	`message` text,
	`source_url` text,
	`email` text,
	`status` text DEFAULT 'new' NOT NULL
);
