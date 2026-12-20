-- The migrator uses a transaction. Preserve referencing rows while rebuilding agent_runs.
CREATE TEMP TABLE saved_daily_plans AS SELECT plan_date, run_id FROM daily_plans;
--> statement-breakpoint
DELETE FROM daily_plans;--> statement-breakpoint
CREATE TABLE `__new_agent_runs` (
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
	CONSTRAINT "agent_run_kind" CHECK("__new_agent_runs"."kind" IN ('prioritize','decompose','status-update')),
	CONSTRAINT "agent_run_status" CHECK("__new_agent_runs"."status" IN ('running','awaiting_input','completed','failed'))
);
--> statement-breakpoint
INSERT INTO `__new_agent_runs`("id", "kind", "task_id", "task_updated_at", "status", "context_json", "provider_state_json", "result_json", "error_code", "version", "created_at", "updated_at") SELECT "id", "kind", "task_id", "task_updated_at", "status", "context_json", "provider_state_json", "result_json", "error_code", "version", "created_at", "updated_at" FROM `agent_runs`;--> statement-breakpoint
DROP TABLE `agent_runs`;--> statement-breakpoint
ALTER TABLE `__new_agent_runs` RENAME TO `agent_runs`;--> statement-breakpoint
INSERT INTO daily_plans(plan_date, run_id) SELECT plan_date, run_id FROM saved_daily_plans;
--> statement-breakpoint
DROP TABLE saved_daily_plans;
