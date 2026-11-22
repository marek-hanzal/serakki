import { z } from "zod";

/** Absolute camera framing: Board-relative view center and exact scale. */
export const CameraPoseSchema = z.strictObject({
	kind: z.literal("pose"),
	x: z.number().min(0).max(1),
	y: z.number().min(0).max(1),
	zoom: z.number().min(0.08).max(1.65),
});

export type CameraPoseSchema = typeof CameraPoseSchema;
export namespace CameraPoseSchema {
	export type Type = z.infer<CameraPoseSchema>;
}
