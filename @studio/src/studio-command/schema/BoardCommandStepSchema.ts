import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { CameraPoseSchema } from "~/game-scene/schema/CameraPoseSchema";
import { RuntimeInspectionSchema } from "~studio/studio-board/schema/RuntimeInspectionSchema";
import { z } from "zod";
import { BoardLineStatusSchema } from "~/engine-worker/schema/BoardLineStatusSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import { DropItemResultSchema } from "~/item-interaction/schema/DropItemResultSchema";
import { RuntimeInstancesSchema } from "~/engine-worker/schema/RuntimeInstancesSchema";
import { RuntimeSnapshotSchema } from "~/engine-worker/schema/RuntimeSnapshotSchema";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { StudioBoardModeSchema } from "~studio/studio-board/schema/StudioBoardModeSchema";
const SuccessBaseSchema = z
	.object({
		id: OpaqueIdSchema,
		status: z.literal("success"),
	})
	.strict();
const SuccessSchema = z.discriminatedUnion("type", [
	SuccessBaseSchema.extend({
		type: z.literal("camera"),
		result: CameraPoseSchema,
	}),
	SuccessBaseSchema.extend({
		type: z.literal("pointer"),
		result: BoardCommandSchema.shape.commands.element.options[1].shape.data,
	}),
	SuccessBaseSchema.extend({
		type: z.literal("button"),
		result: BoardCommandSchema.shape.commands.element.options[2].shape.data,
	}),
	SuccessBaseSchema.extend({
		type: z.literal("reset"),
		result: z
			.object({
				currentSpace: RuntimeIdSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("mode"),
		result: z
			.object({
				mode: StudioBoardModeSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("reset_space"),
		result: z
			.object({
				spaceUid: IdSchema,
				space: RuntimeIdSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("spawn_item"),
		result: z
			.object({
				itemId: RuntimeIdSchema,
				itemUid: IdSchema,
				location: BoardLocationSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("remove_item"),
		result: z
			.object({
				itemId: RuntimeIdSchema,
				itemUid: IdSchema,
				previousLocation: BoardLocationSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("start_line"),
		result: z
			.object({
				jobId: RuntimeIdSchema,
				ownerItemId: RuntimeIdSchema,
				productionUid: IdSchema,
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("cancel_job"),
		result: z
			.object({
				ownerItemId: RuntimeIdSchema,
				jobId: RuntimeIdSchema,
				cancelled: z.boolean(),
			})
			.strict(),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("relocate_item"),
		result: z.strictObject({
			itemId: RuntimeIdSchema,
			itemUid: IdSchema,
			previousLocation: BoardLocationSchema,
			location: BoardLocationSchema,
		}),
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
		type: z.literal("set_time"),
		result: z
			.object({
				timeOfDayMs: GameTimeSchema,
			})
			.strict(),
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
		type: z.literal("show_space"),
		result: z.strictObject({
			space: RuntimeIdSchema,
			spaceUid: IdSchema,
		}),
	}).strict(),
	SuccessBaseSchema.extend({
		type: z.literal("board"),
		result: z
			.object({
				space: RuntimeIdSchema,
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
		result: z.union([
			RuntimeSnapshotSchema,
			RuntimeInspectionSchema,
		]),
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
				id: OpaqueIdSchema,
				type: CommandTypeSchema,
				status: z.literal("failed"),
				error: z.string(),
			})
			.strict(),
		z
			.object({
				id: OpaqueIdSchema,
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
