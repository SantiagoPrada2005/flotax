ALTER TABLE `politicas_local` ADD `hora_apertura` text DEFAULT '09:00' NOT NULL;--> statement-breakpoint
ALTER TABLE `politicas_local` ADD `hora_cierre` text DEFAULT '18:00' NOT NULL;--> statement-breakpoint
UPDATE `politicas_local` SET `cobertura_pericial_pct` = 0;
