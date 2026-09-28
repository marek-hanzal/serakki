import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

const SpaceSchema = z.number().int().nonnegative();
const ModeSchema = z.enum([
	"manual",
	"default",
	"speed_up",
]);

export const BoardCommandSchema = z
	.object({
		commands: z
			.array(
				z.discriminatedUnion("type", [
					z
						.object({
							id: IdSchema,
							type: z.literal("reset"),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("mode"),
							data: z
								.object({
									mode: ModeSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("apply_template"),
							data: z
								.object({
									templateUid: IdSchema,
									space: SpaceSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("spawn_item"),
							data: z
								.object({
									itemUid: IdSchema,
									space: SpaceSchema,
									x: SpaceSchema,
									y: SpaceSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("enqueue_line"),
							data: z
								.object({
									ownerItemId: IdSchema,
									lineUid: IdSchema.optional(),
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("autofill_input"),
							data: z
								.object({
									ownerItemId: IdSchema,
									lineUid: IdSchema,
									inputIndex: NonNegativeIntegerSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("withdraw_input"),
							data: z
								.object({
									ownerItemId: IdSchema,
									lineUid: IdSchema,
									inputIndex: NonNegativeIntegerSchema,
									amount: z
										.enum([
											"one",
											"all",
										])
										.optional(),
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("clear_queue"),
							data: z
								.object({
									ownerItemId: IdSchema,
									lineUid: IdSchema.optional(),
									requestId: IdSchema.optional(),
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("cancel_job"),
							data: z
								.object({
									ownerItemId: IdSchema,
									jobId: IdSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("move"),
							data: z
								.object({
									itemId: IdSchema,
									space: SpaceSchema,
									x: SpaceSchema,
									y: SpaceSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("tick"),
							data: z
								.object({
									elapsedMs: z
										.number()
										.int()
										.positive()
										.safe()
										.max(600_000)
										.refine(
											(value) => value % 100 === 0,
											"Use whole 100 ms simulation steps.",
										),
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("board"),
							data: z
								.object({
									space: SpaceSchema.optional(),
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("line_status"),
							data: z
								.object({
									ownerItemId: IdSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("runtime"),
							data: z
								.object({
									itemId: IdSchema.optional(),
								})
								.strict()
								.optional(),
						})
						.strict(),
					z
						.object({
							id: IdSchema,
							type: z.literal("screenshot"),
						})
						.strict(),
				]),
			)
			.min(1)
			.max(64),
	})
	.strict()
	.superRefine(({ commands }, context) => {
		const ids = new Set<string>();
		let screenshotCount = 0;
		commands.forEach((command, index) => {
			if (command.type === "screenshot") screenshotCount += 1;
			if (ids.has(command.id))
				context.addIssue({
					code: "custom",
					path: [
						"commands",
						index,
						"id",
					],
					message: "Command IDs must be unique within one batch.",
				});
			ids.add(command.id);
		});
		if (screenshotCount > 4)
			context.addIssue({
				code: "custom",
				path: [
					"commands",
				],
				message: "One batch may contain at most four screenshots.",
			});
	})
	.meta({
		$id: "urn:serakki:schema:mcp:board-command-input",
		title: "Editor Board command batch",
		description: "Sequential commands for one ephemeral Editor Board simulation.",
	});

export type BoardCommandSchema = typeof BoardCommandSchema;
export namespace BoardCommandSchema {
	export type Type = z.infer<BoardCommandSchema>;
	export type Command = Type["commands"][number];
	export type Mode = z.infer<typeof ModeSchema>;
}
