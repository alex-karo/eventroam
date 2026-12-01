ALTER TABLE `editions` ADD `attendance_mode` text;--> statement-breakpoint
ALTER TABLE `editions` ADD `languages` text DEFAULT '[]' NOT NULL;