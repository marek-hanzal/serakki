import { z } from "zod";

const AnchorSchema = z.strictObject({
	x: z.number().min(0).max(1),
	y: z.number().min(0).max(1),
});

const MotionSchema = z.strictObject({
	kind: z.literal("move"),
	x: z.number().default(0),
	y: z.number().default(0),
	zoom: z.number().default(0),
	anchor: AnchorSchema.default({
		x: 0.5,
		y: 0.5,
	}),
});

/** Camera motion rates, an absolute Board-relative center/scale, or whole-Board fitting. */
export const CameraCommandSchema = z.discriminatedUnion("kind", [
	MotionSchema,
	z.strictObject({
		kind: z.literal("pose"),
		x: z.number().min(0).max(1),
		y: z.number().min(0).max(1),
		zoom: z.number().min(0.08).max(1.65),
	}),
	z.strictObject({
		kind: z.literal("fit"),
	}),
]);

export type CameraCommandSchema = typeof CameraCommandSchema;
export namespace CameraCommandSchema {
	export type Input = z.input<CameraCommandSchema>;
	export type Type = z.infer<CameraCommandSchema>;
	export type Motion = z.infer<typeof MotionSchema>;
}
