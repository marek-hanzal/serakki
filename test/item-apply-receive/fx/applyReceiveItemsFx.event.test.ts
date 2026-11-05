import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";

import type { GameSession } from "~/game-session/type/GameSession";
import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import {
	createInteractionTestConfig,
	guaranteedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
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

it("publishes one committed item:interacted event with pre-interaction identities", async () => {
	const session = await createTestGameSession({
		config: prepareGameConfigFn(
			createInteractionTestConfig({
				lines: [
					{
						uid: "interaction-line:3e4a732d11cff60b2a95b366:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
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
					},
					{
						uid: "interaction-line:3e4a732d11cff60b2a95b366:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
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
					},
				],
				rule: {
					uid: "interaction:3e4a732d11cff60b2a95b366",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "target",
					},
					dragged: [
						{
							lineUid: "interaction-line:3e4a732d11cff60b2a95b366:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:3e4a732d11cff60b2a95b366:target",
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
			throw new Error("Expected interaction participants.");
		}

		const { event } = await session.runFn(
			applyReceiveItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			}),
		);
		const published = await publication.published;

		expect(event).toEqual({
			type: GameEventEnumSchema.enum.ItemInteracted,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			sourceItemId: "runtime:source",
			sourceItemUid: "source",
			targetItemId: "runtime:target",
			targetItemUid: "target",
			on: "apply" as const,
			interactionUid: "interaction:3e4a732d11cff60b2a95b366",
		});
		expect(published.batch.events).toEqual([
			event,
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: {
					...source,
					interactionSequence: 1,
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

it("publishes exact interaction output placement facts after the interaction outcome", async () => {
	const session = await createTestGameSession({
		config: prepareGameConfigFn(
			createInteractionTestConfig({
				lines: [
					{
						uid: "interaction-line:6c051d41a3a46353fd13bc15:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: guaranteedInteractionOutput(),
					},
					{
						uid: "interaction-line:6c051d41a3a46353fd13bc15:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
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
					},
				],
				rule: {
					uid: "interaction:6c051d41a3a46353fd13bc15",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "target",
					},
					dragged: [
						{
							lineUid: "interaction-line:6c051d41a3a46353fd13bc15:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:6c051d41a3a46353fd13bc15:target",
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
			throw new Error("Expected interaction participants.");
		}

		const { event } = await session.runFn(
			applyReceiveItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			}),
		);
		const published = await publication.published;
		const output = published.runtime.items.find((item) => item.item.uid === "output");
		if (output === undefined) throw new Error("Expected interaction output.");

		expect(published.batch.events).toEqual([
			event,
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: {
					...source,
					interactionSequence: 1,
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
