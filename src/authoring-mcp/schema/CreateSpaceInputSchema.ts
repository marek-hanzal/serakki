import { z } from "zod";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { SpaceLayoutSchema } from "~/space/schema/SpaceLayoutSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

export const CreateSpaceInputSchema = SpaceLayoutSchema.safeExtend({
	revision: NonNegativeIntegerSchema.describe(
		"Project revision from space_collection or project.",
	),
	title: SpaceSchema.shape.title,
	atmosphereUid: SpaceSchema.shape.atmosphereUid,
	width: SpaceSchema.shape.width
		.optional()
		.describe("Defaults to the project's new-Space width."),
	height: SpaceSchema.shape.height
		.optional()
		.describe("Defaults to the project's new-Space height."),
	board: SpaceSchema.shape.board.default([]),
	mask: SpaceSchema.shape.mask,
	origin: SpaceSchema.shape.origin,
	ruleSets: SpaceSchema.shape.ruleSets,
	conditions: SpaceSchema.shape.conditions,
	lines: SpaceSchema.shape.lines,
	reactions: SpaceSchema.shape.reactions,
	interval: SpaceSchema.shape.interval,
	lifetime: SpaceSchema.shape.lifetime,
}).meta({
	...SpaceLayoutSchema.meta(),
	id: "urn:serakki:schema:mcp:create-space-input",
	$id: "urn:serakki:schema:mcp:create-space-input",
	title: "Create space input",
	description:
		"Create one board space with a generated immutable UID. Coordinates are zero-based. Mask lists disabled cells; omitted or empty mask enables the full rectangle. JSON Schema describes structure; canonical validation also requires distinct cells inside the completed dimensions. Omitted dimensions use project defaults; item UIDs must exist in the project.",
});

export type CreateSpaceInputSchema = typeof CreateSpaceInputSchema;
export namespace CreateSpaceInputSchema {
	export type Type = z.infer<CreateSpaceInputSchema>;
}
