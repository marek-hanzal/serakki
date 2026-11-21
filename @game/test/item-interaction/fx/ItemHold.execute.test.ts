import { Effect } from "effect";
import { expect, it } from "vitest";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { EngineWorkerContextSchema } from "~/engine-worker/schema/EngineWorkerContextSchema";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createDropFixtureFx, semanticReferenceFn } from "../support/dropItemFixture";

const config = createInteractionTestConfig({
	rule: {
		uid: 601,
		on: "apply",
		selector: {
			type: "item",
			itemUid: U.target,
		},
		dragged: {
			type: "roll",
			roll: [
				{
					chance: 0.5,
					outcome: [
						{
							type: "time",
							time: 900,
						},
					],
				},
			],
		},
	},
});

it("commits the lease cleanup alone when an active interaction execute fails", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const seeded = yield* createDropFixtureFx(config),
					source = seeded.spawnFn(U.source, 0),
					target = seeded.spawnFn(U.target, 1);
				// A valid save one identity short of the bound: the hold takes the last identity,
				// so settling the drawn interaction cannot renew the source revision and fails.
				const saved = {
					...seeded.readCheckpointFn(),
					identityCursor: Number.MAX_SAFE_INTEGER - 1,
				};
				const fixture = yield* createDropFixtureFx(config, saved);
				expect(
					fixture.resultFn(
						fixture.commandFn({
							op: "ui.interaction.start",
							payload: {
								interactionId: 7,
								origin: {
									kind: "board",
									boardEpoch: 0,
								},
								source: semanticReferenceFn(source),
							},
						}),
					),
				).toBe(true);
				const slot = {
					kind: "slot",
					location: target.location,
					occupant: {
						itemId: target.id,
						itemUid: target.itemUid,
					},
				} as const;
				fixture.controlFn("interaction.target", {
					interactionId: 7,
					targetRevision: 1,
					target: slot,
				});
				const held = fixture.readCheckpointFn();
				expect(held.state.items.find(({ id }) => id === source.id)?.itemHoldId).toEqual(
					expect.any(Number),
				);
				const reply = fixture.commandFn({
					op: "ui.interaction.execute",
					payload: {
						kind: "active",
						interactionId: 7,
						target: slot,
					},
				});
				expect(reply.outcome).toEqual({
					kind: "error",
					error: {
						code: EngineErrorCode.InvalidRuntime,
					},
				});
				expect(reply.events).toEqual([]);
				const released = fixture.readCheckpointFn();
				expect(released.sequence).toBe(held.sequence + 1);
				expect(released.random).toEqual(held.random);
				expect(released.state).toEqual(saved.state);
				expect(fixture.viewFn().interaction).toBeNull();
				expect(
					EngineWorkerContextSchema.parse(fixture.queryFn("publication.context"))
						.readSequence,
				).toBe(released.sequence);
			}),
		),
	);
});
