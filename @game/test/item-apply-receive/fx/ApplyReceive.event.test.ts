import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	InteractionRefs as R,
	attemptInteractionFx,
} from "~test/item-apply-receive/support/attemptInteractionFx";

const removeReplace = 601;

it.effect("publishes one committed item:interacted event with pre-interaction identities", () =>
	Effect.gen(function* () {
		const { fixture, before, attempt, events, after } = yield* attemptInteractionFx(
			createInteractionTestConfig({
				rule: {
					uid: removeReplace,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.target,
					},
					dragged: sequenceFn({
						type: "remove",
					}),
					receiver: sequenceFn({
						type: "replace",
						itemUid: U.result,
					}),
				},
			}),
		);
		const [source, target] = before.items;
		if (source === undefined || target === undefined)
			throw new Error("Expected interaction participants.");
		expect(fixture.readCheckpointFn().sequence).toBe(1);
		// Both consumed participants settle with their pre-interaction identities and no current actor.
		expect(attempt).toMatchObject({
			kind: "interaction",
			source: {
				itemId: source.id,
				previousRevision: source.revision,
				previousLocation: source.location,
				current: null,
			},
			target: {
				itemId: target.id,
				previousRevision: target.revision,
				previousLocation: target.location,
				current: null,
			},
		});
		expect(events).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemInteracted,
				space: 1,
				sourceItemId: R.source.id,
				sourceItemUid: U.source,
				targetItemId: R.target.id,
				targetItemUid: U.target,
				on: "apply",
				interactionUid: removeReplace,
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
				itemUid: source.itemUid,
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
		expect(after.items.some((item) => item.id === target.id)).toBe(false);
		expect(after.items.find((item) => item.itemUid === U.result)?.id).not.toBe(target.id);
	}),
);
