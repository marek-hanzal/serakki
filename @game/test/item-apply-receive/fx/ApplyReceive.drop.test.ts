import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { z } from "zod";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	selfDropFn,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	InteractionRefs as R,
	attemptInteractionFx,
	exactDropCommandFn,
} from "~test/item-apply-receive/support/attemptInteractionFx";

const L = {
	fullBoardUse: 601,
	firstApply: 602,
	laterApply: 603,
	shadowReceive: 604,
} as const;
const participantsFn = (state: z.infer<typeof StateSchema>, reverse = false) => {
	const source = state.items.find((item) => item.id === (reverse ? R.target : R.source).id),
		target = state.items.find((item) => item.id === (reverse ? R.source : R.target).id);
	if (!source || !target) throw new Error("Missing participants.");
	return {
		source,
		target,
	};
};
describe("Apply/Receive drops", () => {
	it.effect(
		"reuses the tool's own cell when a use drop has no closer free cell on a full board",
		() =>
			Effect.gen(function* () {
				const { before, after, attempt, events } = yield* attemptInteractionFx(
					createInteractionTestConfig({
						board: {
							width: 2,
							height: 1,
						},
						rule: {
							uid: L.fullBoardUse,
							on: "apply",
							selector: {
								type: "item",
								itemUid: U.target,
							},
							dragged: selfDropFn(),
						},
					}),
				);
				const { source, target } = participantsFn(before);
				// Renderer settlement reads these exact surviving actor identities.
				expect(attempt).toMatchObject({
					kind: "interaction",
					source: {
						itemId: source.id,
						previousRevision: source.revision,
						previousLocation: source.location,
						current: {
							itemId: source.id,
							itemUid: U.source,
							location: source.location,
						},
					},
					target: {
						itemId: target.id,
						previousRevision: target.revision,
						previousLocation: target.location,
						current: {
							itemId: target.id,
							itemUid: U.target,
							location: target.location,
						},
					},
				});
				expect(after.items.find((item) => item.id === source.id)?.location).toEqual(
					source.location,
				);
				expect(after.items).toHaveLength(2);
				expect(events).toContainEqual(
					expect.objectContaining({
						type: "item:placed",
						itemId: source.id,
						originItemId: source.id,
						location: source.location,
					}),
				);
			}),
	);
	it.effect(
		"lets first Apply Any shadow later Apply and Receive without synthesizing the reverse direction",
		() =>
			Effect.gen(function* () {
				const config = createInteractionTestConfig({
					rule: [
						{
							uid: L.firstApply,
							on: "apply",
							selector: {
								type: "any",
							},
							dragged: selfDropFn(),
						},
						{
							uid: L.laterApply,
							on: "apply",
							selector: {
								type: "item",
								itemUid: U.target,
							},
							dragged: selfDropFn(),
							receiver: sequenceFn({
								type: "replace",
								itemUid: U.result,
							}),
						},
					],
					items: [
						{
							uid: U.target,
							interactions: [
								{
									uid: L.shadowReceive,
									on: "receive",
									selector: {
										type: "any",
									},
								},
							],
						},
					],
				});
				const { fixture, attempt, after } = yield* attemptInteractionFx(config);
				expect(attempt).toMatchObject({
					kind: "interaction",
					interactionUid: L.firstApply,
					on: "apply",
				});
				expect(after.items.find((item) => item.id === R.target.id)?.itemUid).toBe(U.target);
				const reverse = participantsFn(after, true);
				const { reply, result } = fixture.dropFn(
					exactDropCommandFn(reverse.source, reverse.target),
				);
				expect(result.kind).toBe("swap");
				const swapped = fixture.readCheckpointFn().state;
				expect(
					swapped.items.find((item) => item.id === reverse.source.id)?.location,
				).toEqual(reverse.target.location);
				expect(
					swapped.items.find((item) => item.id === reverse.target.id)?.location,
				).toEqual(reverse.source.location);
				expect(reply.events).toEqual([
					{
						type: "item:swapped",
						sourceItemId: reverse.source.id,
						sourceItemUid: U.target,
						targetItemId: reverse.target.id,
						targetItemUid: U.source,
						sourceLocation: reverse.source.location,
						targetLocation: reverse.target.location,
					},
				]);
			}),
	);
});
