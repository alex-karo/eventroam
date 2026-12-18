CREATE TABLE `__new_catalog_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text,
	`edition_id` text,
	`run_id` text,
	`subject_version` integer NOT NULL,
	`changed_fields` text NOT NULL,
	`operation_key` text NOT NULL,
	`actor` text NOT NULL,
	`initiated_by` text,
	`changed_at` text NOT NULL,
	`note` text,
	FOREIGN KEY (`run_id`) REFERENCES `ingestion_runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_catalog_changes`("id", "event_id", "edition_id", "run_id", "subject_version", "changed_fields", "operation_key", "actor", "initiated_by", "changed_at", "note") SELECT "id", "event_id", "edition_id", "run_id", "subject_version", "changed_fields", "operation_key", "actor", "initiated_by", "changed_at", "note" FROM `catalog_changes`;--> statement-breakpoint
DROP TABLE `catalog_changes`;--> statement-breakpoint
ALTER TABLE `__new_catalog_changes` RENAME TO `catalog_changes`;--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_changes_event_operation_uq` ON `catalog_changes` (`operation_key`,`event_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `catalog_changes_edition_operation_uq` ON `catalog_changes` (`operation_key`,`edition_id`);--> statement-breakpoint
CREATE TABLE `__new_url_aliases` (
	`scope` text NOT NULL,
	`path` text NOT NULL,
	`event_id` text NOT NULL,
	`edition_id` text,
	`created_at` text NOT NULL,
	PRIMARY KEY(`scope`, `path`)
);
--> statement-breakpoint
INSERT INTO `__new_url_aliases`("scope", "path", "event_id", "edition_id", "created_at") SELECT "scope", "path", "event_id", "edition_id", "created_at" FROM `url_aliases`;--> statement-breakpoint
DROP TABLE `url_aliases`;--> statement-breakpoint
ALTER TABLE `__new_url_aliases` RENAME TO `url_aliases`;--> statement-breakpoint
CREATE TRIGGER catalog_changes_immutable_delete BEFORE DELETE ON catalog_changes BEGIN SELECT RAISE(ABORT, 'catalog_changes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER catalog_changes_immutable_update BEFORE UPDATE ON catalog_changes BEGIN SELECT RAISE(ABORT, 'catalog_changes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER url_aliases_immutable_delete BEFORE DELETE ON url_aliases BEGIN SELECT RAISE(ABORT, 'public URL aliases are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER url_aliases_immutable_update BEFORE UPDATE ON url_aliases BEGIN SELECT RAISE(ABORT, 'public URL aliases are immutable'); END;
