import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RuntimeInspectionInputSchema } from "~studio/studio-board/schema/RuntimeInspectionInputSchema";
import { RuntimeInstancesInputSchema } from "~/engine-worker/schema/RuntimeInstancesInputSchema";
import { z } from "zod";

import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { StudioBoardModeSchema } from "~studio/studio-board/schema/StudioBoardModeSchema";

const CoordinateSchema = z.number().int().nonnegative();
const screenshotLimit = 4;

export const BoardCommandSchema = z
	.object({
		response: z
			.enum([
				"full",
				"text",
			])
			.optional()
			.describe(
				"full (default) retains typed results; text returns only readable content, without duplicated structured payload.",
			),
		publishEvidence: z
			.boolean()
			.optional()
			.describe("Capture this batch as an immutable MCP resource."),
		commands: z
			.array(
				z.discriminatedUnion("type", [
					z
						.object({
							id: OpaqueIdSchema,
							type: z.literal("instances"),
							data: RuntimeInstancesInputSchema.optional(),
						})
						.strict(),
					z
						.object({
							id: OpaqueIdSchema,
							type: z.literal("reset"),
						})
						.strict(),
					z
						.object({
							id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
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
						id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
							type: z.literal("set_time"),
							data: z
								.object({
									time: GameTimeSchema,
								})
								.strict(),
						})
						.strict(),
					z
						.object({
							id: OpaqueIdSchema,
							type: z.literal("tick"),
							data: z
								.object({
									elapsedMs: z
										.number()
										.int()
										.positive()
										.safe()
										.max(600_000)
										.multipleOf(100, "Use whole 100 ms simulation steps."),
								})
								.strict(),
						})
						.strict(),
					z.strictObject({
						id: OpaqueIdSchema,
						type: z.literal("show_space"),
						data: z.strictObject({
							space: RuntimeIdSchema.describe(
								"Exact initialized runtime Space ID from runtime_snapshot. Selects the visible Board without initializing or rebuilding a Space.",
							),
						}),
					}),
					z
						.object({
							id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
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
							id: OpaqueIdSchema,
							type: z.literal("runtime"),
							data: RuntimeInspectionInputSchema.optional(),
						})
						.strict(),
					z
						.object({
							id: OpaqueIdSchema,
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
		$id: "urn:serakki:schema:mcp:board-command-input",
		title: "Studio Board command batch",
		description:
			"Sequential commands for one ephemeral Studio Board simulation. JSON Schema enforces screenshot count and whole-step Tick duration; command IDs must also be unique across all command types, checked by canonical parsing.",
	});

export type BoardCommandSchema = typeof BoardCommandSchema;
export namespace BoardCommandSchema {
	export type Type = z.infer<BoardCommandSchema>;
	export type Command = Type["commands"][number];
}
