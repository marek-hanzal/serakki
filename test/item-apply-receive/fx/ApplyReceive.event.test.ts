import {
	InteractionTestUids as U,
	interactionCheckpointFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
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

const L = {
	removeReplace: 601,
	output: 602,
} as const;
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
					uid: L.removeReplace,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.target,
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
												itemUid: U.result,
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
		checkpoint: interactionCheckpointFn({
			cheats: {
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: 1,
			spaces: [
				{
					id: 1,
					ownerId: 0,
					creatingDef: U.home,
					activeDef: U.home,
				},
			],
			items: [
				{
					id: 1001,
					revision: 2001,
					itemUid: U.source,
					location: {
						space: 1,
						position: {
							x: 0,
							y: 0,
						},
					},
				},
				{
					id: 1002,
					revision: 2002,
					itemUid: U.target,
					location: {
						space: 1,
						position: {
							x: 1,
							y: 0,
						},
					},
				},
			],
			jobs: [],
		}),
		startPaused: true,
	});
	const publication = captureNextPublication(session);

	try {
		const before = session.getSnapshotFn();
		const source = before.items.find((item) => item.id === 1001);
		const target = before.items.find((item) => item.id === 1002);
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
				space: 1,
				sourceItemId: 1001,
				sourceItemUid: U.source,
				targetItemId: 1002,
				targetItemUid: U.target,
				on: "apply",
				interactionUid: L.removeReplace,
			},
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: {
					...source,
					revision: expect.any(Number),
				},
			},
			{
				type: GameEventEnumSchema.enum.ItemDisappeared,
				itemId: source.id,
				itemUid: source.item.uid,
				location: source.location,
				space: 1,
			},
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: target,
			},
			expect.objectContaining({
				type: GameEventEnumSchema.enum.ItemSpawned,
				itemUid: U.result,
				originItemId: target.id,
				location: target.location,
			}),
		]);
		expect(published.runtime.items.some((item) => item.id === target.id)).toBe(false);
		expect(published.runtime.items.find((item) => item.item.uid === U.result)?.id).not.toBe(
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
					uid: L.output,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.target,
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
		checkpoint: interactionCheckpointFn({
			cheats: {
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: 1,
			spaces: [
				{
					id: 1,
					ownerId: 0,
					creatingDef: U.home,
					activeDef: U.home,
				},
			],
			items: [
				{
					id: 1001,
					revision: 2001,
					itemUid: U.source,
					location: {
						space: 1,
						position: {
							x: 0,
							y: 0,
						},
					},
				},
				{
					id: 1002,
					revision: 2002,
					itemUid: U.target,
					location: {
						space: 1,
						position: {
							x: 1,
							y: 0,
						},
					},
				},
			],
			jobs: [],
		}),
		startPaused: true,
	});
	const publication = captureNextPublication(session);

	try {
		const before = session.getSnapshotFn();
		const source = before.items.find((item) => item.id === 1001);
		const target = before.items.find((item) => item.id === 1002);
		if (source === undefined || target === undefined) {
			throw new Error("Expected interaction participants.");
		}

		const result = await Effect.runPromise(
			session.runFx(dropItemFx(exactDropCommandFn(source, target))),
		);
		expect(result.kind).toBe("interaction");
		const published = await publication.published;
		const output = published.runtime.items.find((item) => item.item.uid === U.output);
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
				interactionUid: L.output,
			},
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot: {
					...source,
					revision: expect.any(Number),
				},
			},
			{
				type: GameEventEnumSchema.enum.ItemDisappeared,
				itemId: source.id,
				itemUid: source.item.uid,
				location: source.location,
				space: 1,
			},
			{
				type: GameEventEnumSchema.enum.ItemSpawned,
				itemId: output.id,
				itemUid: U.output,
				originItemId: 1002,
				location: output.location,
			},
		]);
	} finally {
		publication.unsubscribe();
		await Effect.runPromise(session.disposeFx);
	}
});
