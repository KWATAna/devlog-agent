CREATE TABLE `note_previews` (
	`id` text PRIMARY KEY NOT NULL,
	`source_url` text,
	`suggestions_json` text NOT NULL,
	`applied_json` text NOT NULL
);
