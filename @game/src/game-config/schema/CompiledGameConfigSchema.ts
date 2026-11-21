import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { SpaceTopologySchema } from "~/space/schema/SpaceTopologySchema";

const CompiledSpaceSchema = SpaceSchema.safeExtend({
	topology: SpaceTopologySchema,
});

/** Compiled artifacts require topology; portable authored projects never persist this projection. */
export const CompiledGameConfigSchema = GameConfigSchema.safeExtend({
	spaces: z
		.array(CompiledSpaceSchema)
		.refine(
			(spaces) => new Set(spaces.map(({ uid }) => uid)).size === spaces.length,
			"Space UIDs must be unique.",
		),
}).meta({
	id: "CompiledGameConfigSchema",
	description: "A compiled game config with Build-owned immutable Board topology.",
});

export type CompiledGameConfigSchema = typeof CompiledGameConfigSchema;

export namespace CompiledGameConfigSchema {
	export type Type = z.infer<CompiledGameConfigSchema>;
}
