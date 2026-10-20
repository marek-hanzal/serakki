import { describe, expect, it } from "vitest";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import { readGameAudioCuesFn } from "~/game-audio/fn/readGameAudioCuesFn";
import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readVisibleGameAudioCuesFn";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { LocationSchema } from "~/item-location/schema/LocationSchema";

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

const makeAudioRuntime = (
	currentSpace: number,
	locations: ReadonlyArray<{
		readonly id: string;
		readonly location: LocationSchema.Type;
	}>,
): RuntimeSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	currentSpace,
	templateUidBySpace: {},
	items: locations.map(({ id, location }) => ({
		id,
		location,
		item: producer,
		revision: `revision:${id}`,
	})),
	jobs: [],
	jobQueue: [],
	defaultLineByOwnerItemId: {},
});

describe("readGameAudioCuesFn", () => {
	it("plays only the presented Space using captured origins even after owners are removed", () => {
		const visibleLocation = {
			...boardLocation,
			space: 1,
		};
		const previousRuntime = makeAudioRuntime(0, [
			{
				id: "runtime:hidden",
				location: boardLocation,
			},
			{
				id: "runtime:visible",
				location: visibleLocation,
			},
		]);
		const runtime = makeAudioRuntime(1, []);
		const transition = {
			sequence: 1,
			previousRuntime,
			runtime,
			events: [
				{
					type: GameEventEnumSchema.enum.CurrentSpaceChanged,
					previousSpace: 0,
					currentSpace: 1,
				},
				{
					type: "job:completed",
					space: 0,
					jobId: "job:hidden",
					ownerItemId: "runtime:hidden",
					itemUid: "producer",
					lineUid: "line:1",
				},
				{
					type: "job:completed",
					space: 1,
					jobId: "job:visible",
					ownerItemId: "runtime:visible",
					itemUid: "producer",
					lineUid: "line:1",
				},
				{
					type: "item:spawned",
					itemId: "runtime:hidden-output",
					itemUid: "producer",
					originItemId: "runtime:hidden",
					location: boardLocation,
				},
				{
					type: "item:spawned",
					itemId: "runtime:visible-output",
					itemUid: "producer",
					originItemId: "runtime:visible",
					location: visibleLocation,
				},
				{
					type: "item:discarded",
					space: 0,
					ownerItemId: "runtime:hidden",
					itemUid: "producer",
					quantity: 1,
					source: "expiry-outcome",
					reason: "board:full",
				},
			],
		} satisfies CommittedTransitionSchema.Type;

		expect(readVisibleGameAudioCuesFn(transition, new Map(Object.entries(items)))).toEqual([
			{
				event: GameEventEnumSchema.enum.CurrentSpaceChanged,
				strength: 1,
			},
			{
				event: GameEventEnumSchema.enum.JobCompleted,
				strength: 2,
			},
			{
				event: GameEventEnumSchema.enum.ItemSpawned,
				strength: 1,
			},
		]);
	});

	it("plays Move and Merge for an automated merge that consumes the moving item", () => {
		const destination = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const previousRuntime = makeAudioRuntime(0, [
			{
				id: "runtime:mover",
				location: boardLocation,
			},
		]);
		const runtime = makeAudioRuntime(0, []);
		const transition = {
			sequence: 1,
			previousRuntime,
			runtime,
			events: [
				{
					type: GameEventEnumSchema.enum.ItemMoved,
					itemId: "runtime:mover",
					itemUid: "producer",
					previousLocation: boardLocation,
					location: destination,
				},
				{
					type: GameEventEnumSchema.enum.ItemMerged,
					space: 0,
					sourceItemId: "runtime:mover",
					sourceItemUid: "producer",
					targetItemId: "runtime:target",
					targetItemUid: "producer",
					action: "consume",
					effect: "replace",
					resultItemUid: "producer",
					via: "move",
					targetLocation: destination,
				},
			],
		} satisfies CommittedTransitionSchema.Type;

		expect(readVisibleGameAudioCuesFn(transition, new Map(Object.entries(items)))).toEqual([
			{
				event: GameEventEnumSchema.enum.ItemMoved,
				strength: 1,
			},
			{
				event: GameEventEnumSchema.enum.ItemMerged,
				strength: 2,
			},
		]);
	});

	it("projects accepted queue work and explicit queue clearing", () => {
		expect(
			readGameAudioCuesFn(
				{
					events: [
						{
							type: "job:queued",
							space: 0,
							requestId: "request:1",
							itemUid: "producer",
							ownerItemId: "runtime:producer",
							lineUid: "line:1",
						},
						{
							type: "job-queue:cleared",
							space: 0,
							itemUid: "producer",
							ownerItemId: "runtime:producer",
							clearedRequestCount: 4,
						},
					],
				},
				new Map(Object.entries(items)),
			),
		).toEqual([
			{
				event: GameEventEnumSchema.enum.JobQueued,
				strength: 1,
			},
			{
				event: GameEventEnumSchema.enum.JobQueueCleared,
				strength: 3,
			},
		]);
	});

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

	it("projects every committed event and leaves silence to authored runtime assignment", () => {
		expect(
			readGameAudioCuesFn(
				{
					events: [
						{
							type: "job:aborted",
							space: 0,
							itemUid: "producer",
							jobId: "job:1",
							ownerItemId: "runtime:producer",
							lineUid: "line:1",
							reason: "owner-removed",
						},
						{
							type: "item:discarded",
							space: 0,
							ownerItemId: "runtime:producer",
							itemUid: "item:output",
							quantity: 2,
							source: "expiry-outcome",
							reason: "board:full",
						},
					],
				},
				new Map(),
			),
		).toEqual([
			{
				event: GameEventEnumSchema.enum.JobAborted,
				strength: 2,
			},
			{
				event: GameEventEnumSchema.enum.ItemDiscarded,
				strength: 2,
			},
		]);
	});
	it("preserves semantic order while coalescing repeated event kinds", () => {
		const batch = {
			events: [
				{
					type: GameEventEnumSchema.enum.JobCompleted,
					space: 0,
					itemUid: "producer",
					jobId: "job:1",
					ownerItemId: "runtime:producer",
					lineUid: "line:1",
				},
				{
					type: GameEventEnumSchema.enum.ItemSpawned,
					itemId: "runtime:first",
					itemUid: "item:first",
					originItemId: "runtime:producer",
					location: boardLocation,
				},
				{
					type: GameEventEnumSchema.enum.ItemSpawned,
					itemId: "runtime:second",
					itemUid: "item:second",
					originItemId: "runtime:producer",
					location: boardLocation,
				},
			],
		} satisfies GameEventBatchSchema.Type;

		expect(readGameAudioCuesFn(batch, new Map())).toEqual([
			{
				event: GameEventEnumSchema.enum.JobCompleted,
				strength: 2,
			},
			{
				event: GameEventEnumSchema.enum.ItemSpawned,
				strength: 1.25,
			},
		]);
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
