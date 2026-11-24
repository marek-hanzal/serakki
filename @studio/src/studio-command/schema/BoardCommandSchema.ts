// long-file: 394 lines; one discriminated Board command union whose variant descriptions are the client contract.
import { CameraPoseSchema } from "~/game-scene/schema/CameraPoseSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeInspectionInputSchema } from "~studio/studio-board/schema/RuntimeInspectionInputSchema";
import { RuntimeInstancesInputSchema } from "~/engine-worker/schema/RuntimeInstancesInputSchema";
import { z } from "zod";

import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { StudioBoardModeSchema } from "~studio/studio-board/schema/StudioBoardModeSchema";

const CoordinateSchema = z.number().int().nonnegative();
const screenshotLimit = 4;
const CommandFields = {
	id: OpaqueIdSchema,
	atMs: z
		.number()
		.int()
		.nonnegative()
		.max(60_000)
		.optional()
		.describe(
			"Optional timeline time in milliseconds. When any row has atMs, every row needs a nondecreasing time within the 60-second scene. Camera and pointer keyframes each start at 0 with strictly increasing times per track and are interpolated locally; other commands run in order at their scheduled boundaries.",
		),
};

export const BoardCommandSchema = z
	.object({
		commands: z
			.array(
				z.discriminatedUnion("type", [
					z.strictObject({
						...CommandFields,
						type: z.literal("camera"),
						data: CameraPoseSchema,
					}),
					z.strictObject({
						...CommandFields,
						type: z.literal("pointer"),
						data: z
							.strictObject({
								x: z.number(),
								y: z.number(),
								itemUid: IdSchema.optional(),
							})
							.describe(
								"Continuous Board cell coordinates. Optional itemUid tracks the located runtime identity. A pointer track requires an earlier camera pose.",
							),
					}),
					z.strictObject({
						...CommandFields,
						type: z.literal("button"),
						data: z
							.strictObject({
								down: z.boolean(),
							})
							.describe(
								"Buttons alternate press and release and the batch ends released.",
							),
					}),
					z
						.object({
							...CommandFields,
							type: z.literal("instances"),
							data: RuntimeInstancesInputSchema.optional(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("reset"),
							data: z
								.strictObject({
									spaceUid: IdSchema,
								})
								.optional(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("mode"),
							data: z
								.object({
									mode: StudioBoardModeSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("reset_space"),
							data: z
								.object({
									spaceUid: IdSchema,
									space: RuntimeIdSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("spawn_item"),
							data: z
								.object({
									itemUid: IdSchema,
									space: RuntimeIdSchema,
									x: CoordinateSchema,
									y: CoordinateSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("remove_item"),
							data: z
								.object({
									itemId: RuntimeIdSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("start_line"),
							data: z
								.object({
									ownerItemId: RuntimeIdSchema,
									productionUid: IdSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("cancel_job"),
							data: z
								.object({
									ownerItemId: RuntimeIdSchema,
									jobId: RuntimeIdSchema,
								})
								.strict(),
						})
						.strict(),
					z.strictObject({
						...CommandFields,
						type: z.literal("relocate_item"),
						data: z.strictObject({
							itemId: RuntimeIdSchema,
							targetSpace: RuntimeIdSchema.describe(
								"Exact already initialized runtime Space key, including an owner's Inventory instance. Not a Space definition UID.",
							),
							x: CoordinateSchema,
							y: CoordinateSchema,
						}),
					}),
					z
						.object({
							...CommandFields,
							type: z.literal("move"),
							data: z
								.object({
									itemId: RuntimeIdSchema,
									space: RuntimeIdSchema,
									x: CoordinateSchema,
									y: CoordinateSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("set_time"),
							data: z
								.object({
									timeOfDayMs: GameTimeSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("tick"),
							data: z
								.object({
									elapsedMs: z
										.number()
										.int()
										.positive()
										.safe()
										.max(600_000)
										.multipleOf(
											SimulationStepMs,
											`Use whole ${SimulationStepMs} ms simulation steps.`,
										),
								})
								.strict(),
						})
						.strict(),
					z.strictObject({
						...CommandFields,
						type: z.literal("show_space"),
						data: z.strictObject({
							space: RuntimeIdSchema.describe(
								"Exact initialized runtime Space ID from a runtime step. Does not initialize or rebuild a Space.",
							),
						}),
					}),
					z
						.object({
							...CommandFields,
							type: z.literal("board"),
							data: z
								.object({
									space: RuntimeIdSchema.optional(),
								})
								.strict()
								.optional(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("line_status"),
							data: z
								.object({
									ownerItemId: RuntimeIdSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("runtime"),
							data: RuntimeInspectionInputSchema.optional(),
						})
						.strict(),
					z
						.object({
							...CommandFields,
							type: z.literal("screenshot"),
						})
						.strict(),
				]),
			)
			.min(1)
			.max(64)
			.meta({
				contains: {
					type: "object",
					properties: {
						type: {
							const: "screenshot",
						},
					},
					required: [
						"type",
					],
				},
				minContains: 0,
				maxContains: screenshotLimit,
			}),
	})
	.strict()
	.superRefine(({ commands }, context) => {
		const timed = commands.some((command) => command.atMs !== undefined);
		const firstCamera = commands.findIndex((command) => command.type === "camera");
		const firstPointer = commands.findIndex((command) => command.type === "pointer");
		if (firstPointer >= 0 && (firstCamera < 0 || firstCamera > firstPointer))
			context.addIssue({
				code: "custom",
				path: [
					"commands",
					firstPointer,
				],
				message: "Set a camera pose before directing the pointer.",
			});
		if (timed) {
			for (const type of [
				"camera",
				"pointer",
			] as const) {
				const track = commands.filter((command) => command.type === type);
				if (track.length === 0) continue;
				if (
					track[0]?.atMs !== 0 ||
					track.some(
						(command, index) =>
							index > 0 &&
							command.atMs !== undefined &&
							command.atMs <= (track[index - 1]?.atMs ?? 0),
					)
				)
					context.addIssue({
						code: "custom",
						path: [
							"commands",
						],
						message: `${type} keyframes must start at 0 and have strictly increasing atMs.`,
					});
			}
		}
		let previous = 0;
		let down = false;
		for (const [index, command] of commands.entries()) {
			if (timed && (command.atMs === undefined || command.atMs < previous))
				context.addIssue({
					code: "custom",
					path: [
						"commands",
						index,
						"atMs",
					],
					message: "Timed commands require nondecreasing atMs on every row.",
				});
			previous = command.atMs ?? 0;
			if (command.type === "button") {
				if (command.data.down === down)
					context.addIssue({
						code: "custom",
						path: [
							"commands",
							index,
						],
						message: "Button commands must alternate press and release.",
					});
				down = command.data.down;
			}
		}
		if (down)
			context.addIssue({
				code: "custom",
				path: [
					"commands",
				],
				message: "A command batch must release its held pointer.",
			});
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
		if (screenshotCount > screenshotLimit)
			context.addIssue({
				code: "custom",
				path: [
					"commands",
				],
				message: "One batch may contain at most four screenshots.",
			});
	})
	.meta({
		"x-serakki-canonical-validation": [
			"unique-command-ids",
		],
		id: "BoardCommandSchema",
		title: "Studio Board command batch",
		description:
			"Sequential commands for one ephemeral Studio Board simulation. JSON Schema enforces screenshot count and whole-step Tick duration; command IDs must also be unique across all command types, checked by canonical parsing.",
	});

export type BoardCommandSchema = typeof BoardCommandSchema;
export namespace BoardCommandSchema {
	export type Type = z.infer<BoardCommandSchema>;
	export type Command = Type["commands"][number];
	export type Direction = Extract<
		Command,
		{
			type: "camera" | "pointer" | "button";
		}
	>;
}
