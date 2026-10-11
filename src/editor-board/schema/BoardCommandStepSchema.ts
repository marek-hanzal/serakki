import { z } from "zod";
import { BoardLineStatusSchema } from "~/editor-board/schema/BoardLineStatusSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LocationSchema } from "~/item-location/schema/LocationSchema";
import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import { DropItemResultSchema } from "~/item-interaction/schema/DropItemResultSchema";
import { RuntimeInstancesSchema } from "~/editor-board/schema/RuntimeInstancesSchema";
import { RuntimeSnapshotSchema } from "~/editor-board/schema/RuntimeSnapshotSchema";
const InputTargetSchema = z
	.object({
		ownerItemId: IdSchema,
		lineUid: IdSchema,
		inputIndex: NonNegativeIntegerSchema,
	})
	.strict();
const SuccessBaseSchema = z
	.object({
		id: IdSchema,
		status: z.literal("success"),
	})
	.strict();
const SuccessSchema = z.discriminatedUnion("type", [
	SuccessBaseSchema.extend({
		type: z.literal("reset"),
		result: z
			.object({
				currentSpace: NonNegativeIntegerSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("mode"),
		result: z
			.object({
				mode: z.enum([
					"manual",
					"default",
					"speed_up",
				]),
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("apply_template"),
		result: z
			.object({
				templateUid: IdSchema,
				space: NonNegativeIntegerSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("spawn_item"),
		result: z
			.object({
				itemId: IdSchema,
				itemUid: IdSchema,
				location: BoardLocationSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("remove_item"),
		result: z
			.object({
				itemId: IdSchema,
				itemUid: IdSchema,
				previousLocation: LocationSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("enqueue_line"),
		result: z
			.object({
				requestId: IdSchema,
				ownerItemId: IdSchema,
				lineUid: IdSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("autofill_input"),
		result: InputTargetSchema.extend({
			scheduledItemCount: NonNegativeIntegerSchema,
		}),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("withdraw_input"),
		result: InputTargetSchema.extend({
			withdrawnItemCount: NonNegativeIntegerSchema,
		}),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("clear_queue"),
		result: z
			.object({
				ownerItemId: IdSchema,
				clearedRequestIds: z.array(IdSchema),
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("cancel_job"),
		result: z
			.object({
				ownerItemId: IdSchema,
				jobId: IdSchema,
				cancelled: z.boolean(),
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("move"),
		result: z.discriminatedUnion("kind", [
			DropItemResultSchema.options[0],
			DropItemResultSchema.options[1],
			DropItemResultSchema.options[2],
			DropItemResultSchema.options[3],
		]),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("tick"),
		result: z
			.object({
				elapsedMs: NonNegativeIntegerSchema,
				steps: NonNegativeIntegerSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("board"),
		result: z
			.object({
				space: NonNegativeIntegerSchema,
				text: z.string(),
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("line_status"),
		result: BoardLineStatusSchema,
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("runtime"),
		result: RuntimeSnapshotSchema,
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("instances"),
		result: RuntimeInstancesSchema,
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("screenshot"),
		result: z
			.object({
				mimeType: z.literal("image/png"),
			})
			.strict(),
	}).strict(),
]);
const CommandTypeSchema = z.union(
	BoardCommandSchema.shape.commands.element.options.map((command) => command.shape.type),
);
export const BoardCommandStepSchema = z
	.discriminatedUnion("status", [
		SuccessSchema,
		z
			.object({
				id: IdSchema,
				type: CommandTypeSchema,
				status: z.literal("failed"),
				error: z.string(),
			})
			.strict(),
		z
			.object({
				id: IdSchema,
				type: CommandTypeSchema,
				status: z.literal("skipped"),
				error: z.string(),
			})
			.strict(),
	])
	.meta({
		id: "BoardCommandStepSchema",
		description:
			"Per-command typed success payload or explicit failure/skip, captured at that step.",
	});
export type BoardCommandStepSchema = typeof BoardCommandStepSchema;
export namespace BoardCommandStepSchema {
	export type Type = z.infer<BoardCommandStepSchema>;
}
