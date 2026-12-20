CREATE TABLE `daily_plans` (
	`plan_date` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `agent_runs`(`id`) ON UPDATE no action ON DELETE no action
);

--> statement-breakpoint
INSERT INTO daily_plans (plan_date, run_id)
SELECT plan_date, id
FROM (
  SELECT devlog_plan_date(updated_at) AS plan_date, id,
    row_number() OVER (
      PARTITION BY devlog_plan_date(updated_at) ORDER BY updated_at DESC, id DESC
    ) AS rank
  FROM agent_runs
  WHERE kind = 'prioritize' AND status = 'completed' AND result_json IS NOT NULL
)
WHERE rank = 1;
