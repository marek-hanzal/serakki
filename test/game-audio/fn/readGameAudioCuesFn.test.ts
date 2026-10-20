import { describe, expect, it } from "vitest";

import { readGameAudioCuesFn } from "~/game-audio/fn/readGameAudioCuesFn";
import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

const boardLocation = {
	scope: "board" as const,
	space: 0,
	position: {
		x: 0,
		y: 0,
	},
};

const inputLocation = {
	scope: "input" as const,
	ownerItemId: "runtime:producer",
	lineUid: "line:1",
	inputIndex: 0,
};

const producer = ItemSchema.parse({
	uid: "producer",
	title: "Producer",
	ui: "default",

	artwork: {
		scale: 1,
		default: [
			"artwork:producer",
		],
	},
});
const simpleProducer = {
	...producer,
	uid: "simple",
	ui: "simple" as const,
};
const items = {
	producer,
	simple: simpleProducer,
};

describe("readGameAudioCuesFn", () => {
	it("silences the simple-item job family before coalescing mixed-owner cues", () => {
		const owner = {
			ownerItemId: "runtime:producer",
			itemUid: "producer",
		};
		const job = {
			...owner,
			jobId: "job:1",
			lineUid: "line:1",
		};
		const batch = {
			events: [
				{
					...owner,
					type: "job:queued",
					space: 0,
					requestId: "request:1",
					lineUid: "line:1",
				},
				{
					...job,
					type: "job:started",
					space: 0,
				},
				{
					...owner,
					type: "line-input:autofill-started",
					space: 0,
					lineUid: "line:1",
					scheduledQuantity: 2,
				},
				{
					...job,
					type: "job:completed",
					space: 0,
				},
				{
					...job,
					type: "job:aborted",
					space: 0,
					reason: "owner-removed",
				},
				{
					...owner,
					type: "job-queue:cleared",
					space: 0,
					clearedRequestCount: 2,
				},
			],
		} satisfies GameEventBatchSchema.Type;
		const simpleEvents = batch.events.map((event) => ({
			...event,
			itemUid: "simple",
			ownerItemId: "runtime:simple",
		}));
		const expected = [
			{
				event: GameEventEnumSchema.enum.JobQueued,
				strength: 1,
			},
			{
				event: GameEventEnumSchema.enum.JobStarted,
				strength: 1,
			},
			{
				event: GameEventEnumSchema.enum.LineInputAutofillStarted,
				strength: 2,
			},
			{
				event: GameEventEnumSchema.enum.JobCompleted,
				strength: 2,
			},
			{
				event: GameEventEnumSchema.enum.JobAborted,
				strength: 2,
			},
			{
				event: GameEventEnumSchema.enum.JobQueueCleared,
				strength: 2,
			},
		];
		expect(readGameAudioCuesFn(batch, new Map(Object.entries(items)))).toEqual(expected);
		expect(
			readGameAudioCuesFn(
				{
					events: simpleEvents,
				},
				new Map(Object.entries(items)),
			),
		).toEqual([]);
		expect(
			readGameAudioCuesFn(
				{
					events: [
						...simpleEvents,
						...batch.events,
					],
				},
				new Map(Object.entries(items)),
			),
		).toEqual(expected);
	});

	it("caps dense batches while retaining high-priority terminal feedback", () => {
		const batch = {
			events: [
				{
					type: GameEventEnumSchema.enum.CurrentSpaceChanged,
					previousSpace: 0,
					currentSpace: 1,
				},
				{
					type: GameEventEnumSchema.enum.JobStarted,
					space: 0,
					itemUid: "producer",
					jobId: "job:1",
					ownerItemId: "runtime:producer",
					lineUid: "line:1",
				},
				{
					type: GameEventEnumSchema.enum.ItemSpawned,
					itemId: "runtime:spawn",
					itemUid: "item:spawn",
					originItemId: "runtime:producer",
					location: boardLocation,
				},
				{
					type: GameEventEnumSchema.enum.ItemPlaced,
					itemId: "runtime:placed",
					itemUid: "item:placed",
					originItemId: "runtime:producer",
					previousLocation: inputLocation,
					location: boardLocation,
				},

				{
					type: GameEventEnumSchema.enum.ItemConsumed,
					space: 0,
					sourceItemId: "runtime:source",
					itemUid: "item:source",
					sourceLocation: inputLocation,
				},
				{
					type: GameEventEnumSchema.enum.JobCompleted,
					space: 0,
					itemUid: "producer",
					jobId: "job:1",
					ownerItemId: "runtime:producer",
					lineUid: "line:1",
				},
				{
					type: GameEventEnumSchema.enum.ItemDepleted,
					itemId: "runtime:spent",
					itemUid: "item:spent",
					location: boardLocation,
				},
				{
					type: GameEventEnumSchema.enum.ItemDisappeared,
					space: 0,
					itemId: "runtime:spent",
					itemUid: "item:spent",
					location: boardLocation,
				},
			],
		} satisfies GameEventBatchSchema.Type;

		expect(readGameAudioCuesFn(batch, new Map()).map(({ event }) => event)).toEqual([
			GameEventEnumSchema.enum.JobStarted,
			GameEventEnumSchema.enum.ItemSpawned,
			GameEventEnumSchema.enum.ItemPlaced,
			GameEventEnumSchema.enum.JobCompleted,
			GameEventEnumSchema.enum.ItemDepleted,
			GameEventEnumSchema.enum.ItemDisappeared,
		]);
	});
});
