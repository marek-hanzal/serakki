import { z } from "zod";

/** Current exact subject ownership, independently of ordinary query visibility. */
export const InStackSchema = z
	.object({
		type: z.literal("in-stack"),
	})
	.strict()
	.meta({
		id: "when.InStackSchema",
		description:
			"True when the exact rule subject is sleeping, held by a sleeping form, or inside an Inventory whose ownership ancestry includes a sleeping form. An active top is not in-stack merely because it has predecessors. Use Enable or Disable for either polarity.",
	});

export type InStackSchema = typeof InStackSchema;
export namespace InStackSchema {
	export type Type = z.infer<InStackSchema>;
}
