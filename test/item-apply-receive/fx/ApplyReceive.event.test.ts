import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";

import type { GameSession } from "~/game-session/type/GameSession";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import {
	createInteractionTestConfig,
	exactDropCommandFn,
	guaranteedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";

const captureNextPublication = (session: GameSession) => {
	const initialSequence = session.getTransitionSnapshotFn().sequence;
	let publish: ((transition: CommittedTransitionSchema.Type) => void) | undefined;
	const published = new Promise<CommittedTransitionSchema.Type>((resolve) => {
		publish = resolve;
	});
	const unsubscribe = session.subscribeTransitionsFn((transition) => {
		if (transition.sequence > initialSequence) publish?.(transition);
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
				rule: {
					uid: "interaction:3e4a732d11cff60b2a95b366",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "target",
					},
					dragged: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
					receiver: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "replace",
												itemUid: "result",
											},
										],
									},
								],
							},
						],
					},
				},
			}),
		),
		state: {
			cheats: {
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
		},
		startPaused: true,
	});
	const publication = captureNextPublication(session);

	try {
		const before = session.getSnapshotFn();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
		if (source === undefined || target === undefined) {
			throw new Error("Expected interaction participants.");
		}

		const result = await Effect.runPromise(
			session.runFx(dropItemFx(exactDropCommandFn(source, target))),
		);
		expect(result.kind).toBe("interaction");
		const published = await publication.published;

		expect(published.events).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemInteracted,
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				sourceItemId: "runtime:source",
				sourceItemUid: "source",
				targetItemId: "runtime:target",
				targetItemUid: "target",
				on: "apply",
				interactionUid: "interaction:3e4a732d11cff60b2a95b366",
			},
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
				rule: {
					uid: "interaction:6c051d41a3a46353fd13bc15",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "target",
					},
					dragged: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
					receiver: guaranteedInteractionOutput(),
				},
			}),
		),
		state: {
			cheats: {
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
		},
		startPaused: true,
	});
	const publication = captureNextPublication(session);

	try {
		const before = session.getSnapshotFn();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
		if (source === undefined || target === undefined) {
			throw new Error("Expected interaction participants.");
		}

		const result = await Effect.runPromise(
			session.runFx(dropItemFx(exactDropCommandFn(source, target))),
		);
		expect(result.kind).toBe("interaction");
		const published = await publication.published;
		const output = published.runtime.items.find((item) => item.item.uid === "output");
		if (output === undefined) throw new Error("Expected interaction output.");

		expect(published.events).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemInteracted,
				space: source.location.space,
				sourceItemId: source.id,
				sourceItemUid: source.item.uid,
				targetItemId: target.id,
				targetItemUid: target.item.uid,
				on: "apply",
				interactionUid: "interaction:6c051d41a3a46353fd13bc15",
			},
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
