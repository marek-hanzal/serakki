import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	createDropFixtureFx,
	exactReferenceFn,
	semanticReferenceFn,
} from "../support/dropItemFixture";
import { configFn, locationFn } from "./ItemHold.test/fixture";

describe("held item drop", () => {
	it.each([
		"move",
		"swap",
		"interaction",
	] as const)("releases the hold in the successful %s drop candidate", async (kind) => {
		await Effect.runPromise(
			Effect.scoped(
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
					expect(before.state.items.find(({ id }) => id === source.id)?.itemHoldId).toBe(
						hold.holdId,
					);
					const { result, reply } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						itemHoldId: hold.holdId,
						target: {
							kind: "slot",
							location: locationFn(3, source.location.space),
							occupant:
								target === null
									? null
									: {
											itemId: target.id,
											revision: target.revision,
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
			),
		);
	});
	it("rejects stale drop ownership and ignores late cleanup of a successor hold", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(configFn()),
						source = fixture.spawnFn(U.source, 0),
						first = fixture.holdFn(source);
					fixture.resultFn(
						fixture.commandFn({
							op: "interaction.release",
							payload: first,
						}),
					);
					const second = fixture.holdFn(source);
					fixture.resultFn(
						fixture.commandFn({
							op: "interaction.release",
							payload: first,
						}),
					);
					const before = fixture.readCheckpointFn();
					expect(
						fixture.dropFn({
							kind: "semantic",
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
						fixture.dropFn({
							kind: "exact",
							source: exactReferenceFn(source),
							itemHoldId: first.holdId,
							target: {
								kind: "slot",
								location: locationFn(1, source.location.space),
								occupant: null,
							},
						}).result,
					).toMatchObject({
						kind: "reject",
						reason: "stale-source",
					});
					expect(fixture.readCheckpointFn()).toEqual(before);
					expect(before.state.items[0]).toMatchObject({
						location: source.location,
						revision: source.revision,
						itemHoldId: second.holdId,
					});
				}),
			),
		);
	});
});
