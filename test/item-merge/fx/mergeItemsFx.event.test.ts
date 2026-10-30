import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";

import type { GameSession } from "~/game-session/type/GameSession";
import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import {
	createMergeTestConfig,
	guaranteedMergeOutput,
} from "~test/item-merge/support/createMergeTestConfig";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";

const captureNextPublication = (session: GameSession) => {
	let publish:
		| ((publication: {
				readonly batch: GameEventBatchSchema.Type;
				readonly runtime: RuntimeSchema.Type;
		  }) => void)
		| undefined;
	const published = new Promise<{
		readonly batch: GameEventBatchSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}>((resolve) => {
		publish = resolve;
	});
	const unsubscribe = session.subscribeEventsFn((batch) => {
		publish?.({
			batch,
			runtime: session.getSnapshotFn(),
		});
	});
	return {
		published,
		unsubscribe,
	};
};

it("publishes one committed item:merged event with pre-merge identities", async () => {
	const session = await createTestGameSession({
		config: prepareGameConfigFn(
			createMergeTestConfig({
				rule: {
					target: {
						type: "item",
						itemUid: "target",
					},
					action: "consume",
					effect: "replace",
					result: "result",
				},
			}),
		),
		state: {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [
				{
					id: "runtime:source",
					itemUid: "source",
					location: {
						scope: "board" as const,
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				},
				{
					id: "runtime:target",
					itemUid: "target",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 1,
							y: 0,
						},
					},
				},
			],
			jobs: [],
			jobQueue: [],
		},
		tickIntervalMs: 60_000,
	});
	const publication = captureNextPublication(session);

	try {
		const before = session.getSnapshotFn();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
		if (source === undefined || target === undefined) {
			throw new Error("Expected merge participants.");
		}

		const { event } = await session.runFn(
			mergeItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			}),
		);
		const published = await publication.published;

		expect(event).toEqual({
			type: GameEventEnumSchema.enum.ItemMerged,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			sourceItemId: "runtime:source",
			sourceItemUid: "source",
			targetItemId: "runtime:target",
			targetItemUid: "target",
			action: "consume",
			effect: "replace",
			resultItemUid: "result",
		});
		expect(published.batch.events).toEqual([
			event,
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: source,
			},
		]);
		expect(published.runtime.items.find((item) => item.id === "runtime:target")?.item.uid).toBe(
			"result",
		);
	} finally {
		publication.unsubscribe();
		await Effect.runPromise(session.disposeFx);
	}
});

it("publishes exact merge output placement facts after the merge outcome", async () => {
	const session = await createTestGameSession({
		config: prepareGameConfigFn(
			createMergeTestConfig({
				rule: {
					target: {
						type: "item",
						itemUid: "target",
					},
					action: "consume",
					effect: "keep",
					outcome: guaranteedMergeOutput(),
				},
			}),
		),
		state: {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [
				{
					id: "runtime:source",
					itemUid: "source",
					location: {
						scope: "board" as const,
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				},
				{
					id: "runtime:target",
					itemUid: "target",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 1,
							y: 0,
						},
					},
				},
			],
			jobs: [],
			jobQueue: [],
		},
		tickIntervalMs: 60_000,
	});
	const publication = captureNextPublication(session);

	try {
		const before = session.getSnapshotFn();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
		if (source === undefined || target === undefined) {
			throw new Error("Expected merge participants.");
		}

		const { event } = await session.runFn(
			mergeItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			}),
		);
		const published = await publication.published;
		const output = published.runtime.items.find((item) => item.item.uid === "output");
		if (output === undefined) throw new Error("Expected merge output.");

		expect(published.batch.events).toEqual([
			event,
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: source,
			},
			{
				type: GameEventEnumSchema.enum.ItemSpawned,
				itemId: output.id,
				itemUid: "output",
				originItemId: "runtime:source",
				location: output.location,
			},
		]);
	} finally {
		publication.unsubscribe();
		await Effect.runPromise(session.disposeFx);
	}
});
