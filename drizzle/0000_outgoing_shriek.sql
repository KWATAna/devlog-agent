CREATE TABLE `agent_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`task_id` text,
	`task_updated_at` integer,
	`status` text NOT NULL,
	`context_json` text NOT NULL,
	`provider_state_json` text,
	`result_json` text,
	`error_code` text,
	`version` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "agent_run_kind" CHECK("agent_runs"."kind" IN ('prioritize','decompose')),
	CONSTRAINT "agent_run_status" CHECK("agent_runs"."status" IN ('running','awaiting_input','completed','failed'))
);
--> statement-breakpoint
CREATE TABLE `creation_batches` (
	`request_id` text PRIMARY KEY NOT NULL,
	`parent_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`child_ids_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`parent_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'todo' NOT NULL,
	`priority` text DEFAULT 'medium' NOT NULL,
	`parent_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`parent_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "task_status" CHECK("tasks"."status" IN ('todo','in-progress','done')),
	CONSTRAINT "task_priority" CHECK("tasks"."priority" IN ('low','medium','high'))
);
--> statement-breakpoint
CREATE INDEX `task_parent` ON `tasks` (`parent_id`);--> statement-breakpoint
CREATE INDEX `task_status_idx` ON `tasks` (`status`);--> statement-breakpoint
CREATE INDEX `task_priority_date` ON `tasks` (`priority`,`created_at`);