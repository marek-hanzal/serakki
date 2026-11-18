import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { compileSpaceTopologyFn } from "~/space/fn/compileSpaceTopologyFn";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { SpaceTopologySchema } from "~/space/schema/SpaceTopologySchema";

const CompiledSpaceSchema = SpaceSchema.safeExtend({
	topology: SpaceTopologySchema,
}).superRefine((space, context) => {
	// Compiled directories are an external boundary. Check once before unchecked spans are used.
	const expected = compileSpaceTopologyFn(space);
	for (const field of [
		"playable",
		"cells",
		"offsets",
		"edges",
	] as const)
		if (JSON.stringify(space.topology[field]) !== JSON.stringify(expected[field]))
			context.addIssue({
				code: "custom",
				path: [
					"topology",
					field,
				],
				message:
					"Compiled topology must exactly match the Space geometry and row-major neighbor order.",
			});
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
	description: "A compiled game config with validated immutable Board topology.",
});

export type CompiledGameConfigSchema = typeof CompiledGameConfigSchema;

export namespace CompiledGameConfigSchema {
	export type Type = z.infer<CompiledGameConfigSchema>;
}
