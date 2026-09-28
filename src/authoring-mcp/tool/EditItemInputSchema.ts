import { z } from "zod";
import { match, P } from "ts-pattern";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

const editableFields = z.object(ItemSchema.shape).omit({
	uid: true,
}).shape;

// Optional canonical fields can be cleared. Defaulted fields remain replaceable,
// but their defaults must not materialize when a patch omits them.
const itemPatch = z
	.object(
		Object.fromEntries(
			Object.entries(editableFields).map(([key, field]) => [
				key,
				match(field)
					.with(P.instanceOf(z.ZodDefault), (schema) => schema.removeDefault().optional())
					.with(P.instanceOf(z.ZodOptional), (schema) => schema.nullable())
					.otherwise((schema) => schema.optional()),
			]),
		) as {
			[Key in keyof typeof editableFields]: (typeof editableFields)[Key] extends z.ZodDefault<
				infer Inner
			>
				? z.ZodOptional<Inner>
				: (typeof editableFields)[Key] extends z.ZodOptional<infer Inner>
					? z.ZodNullable<z.ZodOptional<Inner>>
					: z.ZodOptional<(typeof editableFields)[Key]>;
		},
	)
	.strict()
	.refine((value) => Object.keys(value).length > 0, "Patch must replace at least one field.")
	.meta({
		id: "ItemPatchSchema",
		minProperties: 1,
		description: "Top-level replacements accepted for an existing item.",
	});

/** Strict replace patches; omitted fields stay unchanged and null clears optional fields. */
export const EditItemInputSchema = z
	.object({
		itemUid: IdSchema.describe("The immutable item UID returned by item_collection."),
		revision: z
			.number()
			.int()
			.nonnegative()
			.optional()
			.describe(
				"Optional project revision returned by item_json. Supply it when replacing structured fields so a stale read is rejected instead of overwriting newer authoring changes.",
			),
		patch: itemPatch.describe(
			"Top-level replacements. Omitted fields remain unchanged; null clears an optional field.",
		),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:edit-item-input",
		$id: "urn:serakki:schema:mcp:edit-item-input",
		title: "Edit item tool input",
		description: "Identity, revision, and replacement patch for one item.",
	});
export type EditItemInputSchema = typeof EditItemInputSchema;
export namespace EditItemInputSchema {
	export type Type = z.output<EditItemInputSchema>;
}
