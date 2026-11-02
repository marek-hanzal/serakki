import { z } from "zod";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

const editableFields = z.object(ItemSchema.shape).omit({
	uid: true,
}).shape;

// Optional canonical fields can be cleared. Defaulted fields remain replaceable,
// but their defaults must not materialize when a patch omits them.
export const ItemPatchSchema = z
	.object({
		title: editableFields.title.optional(),
		description: editableFields.description.nullable(),
		keywords: editableFields.keywords.nullable(),
		groups: editableFields.groups.nullable(),
		ui: editableFields.ui.optional(),
		trigger: editableFields.trigger.optional(),
		progress: editableFields.progress.optional(),
		music: editableFields.music.nullable(),
		artwork: editableFields.artwork.optional(),
		lighting: editableFields.lighting.nullable(),
		ruleSets: editableFields.ruleSets.removeDefault().optional(),
		conditions: editableFields.conditions.removeDefault().optional(),
		influences: editableFields.influences.removeDefault().optional(),
		counters: editableFields.counters.nullable(),
		reactions: editableFields.reactions.nullable(),
		moves: editableFields.moves.nullable(),
		interactions: editableFields.interactions.nullable(),
		lifetime: editableFields.lifetime.nullable(),
		interval: editableFields.interval.nullable(),
		production: editableFields.production.nullable(),
		lines: editableFields.lines.removeDefault().optional(),
	} satisfies Record<keyof typeof editableFields, z.ZodType>)
	.strict()
	.refine((value) => Object.keys(value).length > 0, "Patch must replace at least one field.")
	.meta({
		id: "ItemPatchSchema",
		minProperties: 1,
		description: "Top-level replacements accepted for an existing item.",
	});

export type ItemPatchSchema = typeof ItemPatchSchema;
export namespace ItemPatchSchema {
	export type Type = z.output<ItemPatchSchema>;
}
