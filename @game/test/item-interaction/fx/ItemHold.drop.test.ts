import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createDropFixtureFx, semanticReferenceFn } from "../support/dropItemFixture";
import { configFn, locationFn } from "./ItemHold.test/fixture";

describe("held item drop", () => {
	it.effect.each([
		"move",
		"swap",
		"interaction",
	] as const)("releases the hold in the successful %s drop candidate", (kind) =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(configFn()),
				source = fixture.spawnFn(U.source, 0),
				target =
					kind === "move"
						? null
						: fixture.spawnFn(kind === "interaction" ? U.target : U.blocker, 3),
				hold = fixture.holdFn(source);
			expect(
				fixture.dropFn({
					kind: "semantic",
					origin: {
						kind: "tool",
					},
					source: semanticReferenceFn(source),
					target: {
						kind: "slot",
						location: locationFn(2, source.location.space),
						occupant: null,
					},
				}).result,
			).toMatchObject({
				kind: "reject",
				reason: "blocked",
			});
			const before = fixture.readCheckpointFn();
			expect(before.state.items.find(({ id }) => id === source.id)?.itemHoldId).toEqual(
				expect.any(Number),
			);
			const { result, reply } = fixture.dropFn({
				kind: "active",
				interactionId: hold.interactionId,
				target: {
					kind: "slot",
					location: locationFn(3, source.location.space),
					occupant: target && {
						itemId: target.id,
						itemUid: target.itemUid,
					},
				},
			});
			expect(result.kind).toBe(kind);
			expect(
				fixture
					.readCheckpointFn()
					.state.items.every(({ itemHoldId }) => itemHoldId === undefined),
			).toBe(true);
			expect(reply.sequence).toBe(before.sequence + 1);
		}),
	);
	it.effect("rejects stale drop ownership and ignores late cleanup of a successor hold", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(configFn()),
				source = fixture.spawnFn(U.source, 0),
				first = fixture.holdFn(source);
			fixture.releaseFn(first);
			const second = fixture.holdFn(source);
			fixture.releaseFn(first);
			const before = fixture.readCheckpointFn();
			expect(
				fixture.dropFn({
					kind: "semantic",
					origin: {
						kind: "tool",
					},
					source: semanticReferenceFn(source),
					target: {
						kind: "slot",
						location: locationFn(2, source.location.space),
						occupant: null,
					},
				}).result,
			).toMatchObject({
				kind: "reject",
				reason: "blocked",
			});
			expect(
				fixture.commandFn({
					op: "ui.interaction.execute",
					payload: {
						kind: "active",
						interactionId: first.interactionId,
						target: {
							kind: "slot",
							location: locationFn(1, source.location.space),
							occupant: null,
						},
					},
				}).outcome,
			).toEqual({
				kind: "error",
				error: {
					code: EngineErrorCode.InteractionRetired,
				},
			});
			expect(fixture.readCheckpointFn()).toEqual(before);
			expect(before.state.items[0]).toMatchObject({
				location: source.location,
				revision: source.revision,
				itemHoldId: expect.any(Number),
			});
			expect(fixture.viewFn().interaction).toMatchObject({
				interactionId: second.interactionId,
			});
		}),
	);
});
