import { z } from "zod";
import { SerapackReleaseChannelSchema } from "./SerapackReleaseChannelSchema.ts";

/** External values must be absent together or form the complete trusted channel. */
export const SerapackReleaseChannelInputSchema = z
	.strictObject({
		issuer: z.string().optional(),
		workflow: z.string().optional(),
	})
	.transform((input) =>
		input.issuer === undefined && input.workflow === undefined ? null : input,
	)
	.pipe(SerapackReleaseChannelSchema);

export type SerapackReleaseChannelInputSchema = typeof SerapackReleaseChannelInputSchema;

export namespace SerapackReleaseChannelInputSchema {
	export type Type = z.infer<SerapackReleaseChannelInputSchema>;
}
