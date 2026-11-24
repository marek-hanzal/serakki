import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { attemptInteractionFx } from "~test/item-apply-receive/support/attemptInteractionFx";

const removeReplace = 601;

it.effect("settles one committed interaction with pre-interaction identities", () =>
	Effect.gen(function* () {
		const { fixture, before, attempt, after } = yield* attemptInteractionFx(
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
		expect(after.items.some((item) => item.id === target.id)).toBe(false);
		expect(after.items.some((item) => item.id === source.id)).toBe(false);
		const replacement = after.items.find((item) => item.itemUid === U.result);
		expect(replacement?.id).not.toBe(target.id);
		expect(replacement?.location).toEqual(target.location);
	}),
);
