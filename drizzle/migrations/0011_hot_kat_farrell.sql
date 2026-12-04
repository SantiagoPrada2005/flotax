CREATE TABLE `casos_disputa_alquiler` (
	`id` text PRIMARY KEY NOT NULL,
	`local_id` text NOT NULL,
	`reserva_id` text NOT NULL,
	`vehiculo_id` text NOT NULL,
	`gravedad` text NOT NULL,
	`motivo` text NOT NULL,
	`descripcion` text NOT NULL,
	`estado` text DEFAULT 'ABIERTO' NOT NULL,
	`resolucion` text,
	`abierto_por_id` text NOT NULL,
	`cerrado_por_id` text,
	`abierto_en` integer NOT NULL,
	`cerrado_en` integer,
	`actualizado_en` integer NOT NULL,
	FOREIGN KEY (`local_id`) REFERENCES `locales_alquiler`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reserva_id`) REFERENCES `reservas`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`vehiculo_id`) REFERENCES `vehiculos`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`abierto_por_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cerrado_por_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `casos_disputa_reserva_abierto_uq` ON `casos_disputa_alquiler` (`reserva_id`) WHERE estado = 'ABIERTO';--> statement-breakpoint
CREATE INDEX `casos_disputa_vehiculo_idx` ON `casos_disputa_alquiler` (`vehiculo_id`,`estado`,`gravedad`);--> statement-breakpoint
CREATE INDEX `casos_disputa_local_idx` ON `casos_disputa_alquiler` (`local_id`,`estado`,`abierto_en`);--> statement-breakpoint
ALTER TABLE `politicas_local` ADD `dias_retencion_evidencia` integer DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE `vehiculos` ADD `fuera_servicio_manual` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `vehiculos` SET `fuera_servicio_manual` = 1 WHERE `estado` = 'FUERA_SERVICIO';--> statement-breakpoint
ALTER TABLE `reservas` ADD `evidencia_purgada_en` integer;