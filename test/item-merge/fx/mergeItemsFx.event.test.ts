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
				lines: [
					{
						uid: "merge-line:3e4a732d11cff60b2a95b366:target",
						title: "target Merge",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: [
							{
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "replace",
												itemUid: "result",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
					{
						uid: "merge-line:3e4a732d11cff60b2a95b366:dragged",
						title: "dragged Merge",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: [
							{
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "remove",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				],
				rule: {
					uid: "merge:3e4a732d11cff60b2a95b366",
					on: "dragged" as const,
					first: "dragged",
					target: {
						type: "item",
						itemUid: "target",
					},
					dragged: [
						{
							lineUid: "merge-line:3e4a732d11cff60b2a95b366:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "merge-line:3e4a732d11cff60b2a95b366:target",
							weight: 1,
						},
					],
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
			on: "dragged" as const,
			mergeUid: "merge:3e4a732d11cff60b2a95b366",
		});
		expect(published.batch.events).toEqual([
			event,
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: {
					...source,
					mergeSequence: 1,
					revision: expect.any(String),
				},
			},
			{
				type: GameEventEnumSchema.enum.ItemDisappeared,
				itemId: source.id,
				itemUid: source.item.uid,
				location: source.location,
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
			},
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: target,
			},
			expect.objectContaining({
				type: GameEventEnumSchema.enum.ItemSpawned,
				itemUid: "result",
				originItemId: target.id,
				location: target.location,
			}),
		]);
		expect(published.runtime.items.some((item) => item.id === target.id)).toBe(false);
		expect(published.runtime.items.find((item) => item.item.uid === "result")?.id).not.toBe(
			target.id,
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
				lines: [
					{
						uid: "merge-line:6c051d41a3a46353fd13bc15:target",
						title: "target Merge",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: guaranteedMergeOutput(),
					},
					{
						uid: "merge-line:6c051d41a3a46353fd13bc15:dragged",
						title: "dragged Merge",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: [
							{
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "remove",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				],
				rule: {
					uid: "merge:6c051d41a3a46353fd13bc15",
					on: "dragged" as const,
					first: "dragged",
					target: {
						type: "item",
						itemUid: "target",
					},
					dragged: [
						{
							lineUid: "merge-line:6c051d41a3a46353fd13bc15:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "merge-line:6c051d41a3a46353fd13bc15:target",
							weight: 1,
						},
					],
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
				snapshot: {
					...source,
					mergeSequence: 1,
					revision: expect.any(String),
				},
			},
			{
				type: GameEventEnumSchema.enum.ItemDisappeared,
				itemId: source.id,
				itemUid: source.item.uid,
				location: source.location,
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
			},
			{
				type: GameEventEnumSchema.enum.ItemSpawned,
				itemId: output.id,
				itemUid: "output",
				originItemId: "runtime:target",
				location: output.location,
			},
		]);
	} finally {
		publication.unsubscribe();
		await Effect.runPromise(session.disposeFx);
	}
});
