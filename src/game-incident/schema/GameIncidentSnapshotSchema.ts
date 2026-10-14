import { z } from "zod";

import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { VersionSchema } from "~/game-version/schema/VersionSchema";

/** Captured session input for headless incident replay, never a game distribution format. */
export const GameIncidentSnapshotSchema = z
	.object({
		config: GameConfigSchema,
		version: VersionSchema,
		serakki: SerakkiVersionSchema,
		contentHash: z.string().regex(/^[a-f0-9]{64}$/),
	})
	.strict();

export type GameIncidentSnapshotSchema = typeof GameIncidentSnapshotSchema;

export namespace GameIncidentSnapshotSchema {
	export type Type = z.infer<GameIncidentSnapshotSchema>;
}
