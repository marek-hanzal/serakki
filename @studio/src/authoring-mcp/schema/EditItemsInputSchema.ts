import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemEditSchema } from "~studio/item-authoring/schema/ItemEditSchema";
import { ItemPatchSchema } from "~studio/item-authoring/schema/ItemPatchSchema";

/** A single token pins all changes; each item is addressed once. */
export const EditItemsInputSchema = z
	.strictObject({
		token: OpaqueIdSchema.describe(
			"The token from a current project read or successful authoring receipt.",
		),
		items: z
			.array(
				z
					.strictObject({
						itemUid: IdSchema,
						patch: ItemPatchSchema.optional(),
						edits: z
							.array(ItemEditSchema)
							.min(1)
							.max(20)
							.optional()
							.describe(
								"1–20 UID-addressed entry edits applied in order before the patch; a patch field and an edit may not change the same field.",
							),
					})
					.superRefine(({ patch, edits }, context) => {
						if (patch === undefined && edits === undefined)
							context.addIssue({
								code: "custom",
								message: "Supply patch, edits or both.",
							});
						for (const [index, { at }] of (edits ?? []).entries()) {
							const field = at === "production.lines" ? "production" : at;
							if (patch !== undefined && Object.hasOwn(patch, field))
								context.addIssue({
									code: "custom",
									path: [
										"edits",
										index,
									],
									message: `patch.${field} replaces the same field; send that change once.`,
								});
						}
					}),
			)
			.min(1)
			.max(20),
	})
	.meta({
		id: "urn:serakki:schema:mcp:edit-items-input",
		$id: "urn:serakki:schema:mcp:edit-items-input",
		title: "Edit items tool input",
		description:
			"Patches and entry edits for 1–20 distinct existing items against one project snapshot; only the final candidate validates.",
		"x-serakki-canonical-validation": [
			"unique-item-uids",
			"patch-or-edits",
			"patch-and-edits-disjoint",
		],
	});
