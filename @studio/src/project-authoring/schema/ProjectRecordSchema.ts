import { z } from "zod";

import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";

/** Canonical project value without duplicated display metadata. */
export const ProjectRecordSchema = z
	.object({
		projectId: OpaqueIdSchema,
		config: GameConfigSchema,
		version: VersionPartsSchema,
		revision: z.number().int().nonnegative(),
		createdAtMs: z.number().int().nonnegative(),
		updatedAtMs: z.number().int().nonnegative(),
	})
	.strict()
	.refine(({ createdAtMs, updatedAtMs }) => updatedAtMs >= createdAtMs, {
		message: "updatedAtMs must not precede createdAtMs.",
		path: [
			"updatedAtMs",
		],
	})
	.meta({
		id: "StudioProjectRecordSchema",
		description: "One canonical Studio project value.",
	});

export type ProjectRecordSchema = typeof ProjectRecordSchema;

export namespace ProjectRecordSchema {
	export type Type = z.infer<ProjectRecordSchema>;
}
