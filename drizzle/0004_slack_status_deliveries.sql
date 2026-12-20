CREATE TABLE `slack_status_deliveries` (
	`plan_date` text NOT NULL,
	`destination_key` text NOT NULL,
	`attempt_id` text NOT NULL,
	`run_id` text,
	`source` text NOT NULL,
	`state` text NOT NULL,
	`channel_label` text NOT NULL,
	`updated_at` integer NOT NULL,
	`error` text,
	`retry_at` integer,
	PRIMARY KEY(`plan_date`, `destination_key`)
);
