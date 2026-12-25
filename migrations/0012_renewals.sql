CREATE TABLE `renewals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`vehicle_id` integer NOT NULL,
	`kind` text NOT NULL,
	`expires_on` text NOT NULL,
	`cost_cents` integer,
	`r2_key` text,
	`content_type` text,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "renewals_file_complete" CHECK(("renewals"."r2_key" IS NULL) = ("renewals"."content_type" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `renewals_r2_key_unique` ON `renewals` (`r2_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `renewals_vehicle_id_kind_expires_on_unique` ON `renewals` (`vehicle_id`,`kind`,`expires_on`);