import { z } from "zod";
import { CameraCommandSchema } from "~/game-scene/schema/CameraCommandSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

const PoseSchema = CameraCommandSchema.transform((command, context) => {
	if (command.kind === "pose") return command;
	context.addIssue({
		code: "custom",
		message: "Camera keyframes require an absolute pose.",
	});
	return z.NEVER;
});

/** Authored cell hints may bind to one visible runtime identity for that approach/contact. */
export const SceneSchema = z
	.strictObject({
		template: IdSchema,
		space: z.int().nonnegative(),
		durationMs: z.number().positive().max(60_000),
		camera: z
			.array(
				z.strictObject({
					atMs: z.number().nonnegative(),
					pose: PoseSchema,
				}),
			)
			.min(2),
		pointer: z
			.array(
				z.strictObject({
					atMs: z.number().nonnegative(),
					x: z.number(),
					y: z.number(),
					itemUid: IdSchema.optional(),
				}),
			)
			.min(2),
		buttons: z.array(
			z.strictObject({
				atMs: z.number().nonnegative(),
				down: z.boolean(),
			}),
		),
	})
	.superRefine((scene, context) => {
		for (const track of [
			scene.camera,
			scene.pointer,
			scene.buttons,
		]) {
			if (
				track.some(
					(entry, index) =>
						entry.atMs > scene.durationMs ||
						(index > 0 && entry.atMs <= track[index - 1]!.atMs),
				)
			)
				context.addIssue({
					code: "custom",
					message: "Tracks must be strictly ordered within the scene duration.",
				});
		}
		for (const track of [
			scene.camera,
			scene.pointer,
		]) {
			if (track[0]!.atMs !== 0 || track.at(-1)!.atMs !== scene.durationMs)
				context.addIssue({
					code: "custom",
					message: "Camera and pointer tracks must cover the whole scene.",
				});
		}
		if (
			scene.buttons.length % 2 !== 0 ||
			scene.buttons.some((event, index) => event.down !== (index % 2 === 0))
		)
			context.addIssue({
				code: "custom",
				message: "Mouse events must alternate down/up and finish released.",
			});
		if (
			scene.buttons.some((event) => !scene.pointer.some((point) => point.atMs === event.atMs))
		)
			context.addIssue({
				code: "custom",
				message: "Every mouse contact needs an explicit pointer keyframe.",
			});
	});

export type SceneSchema = typeof SceneSchema;
export namespace SceneSchema {
	export type Type = z.infer<SceneSchema>;
}
