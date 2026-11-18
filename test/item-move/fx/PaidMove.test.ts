import assert from "node:assert/strict";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";

it("keeps paid work through blocked retries and hydration, then completes one step without charging again", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = createInteractionTestConfig({
					board: {
						width: 3,
						height: 1,
					},
					rule: {
						uid: 601,
						on: "apply",
						selector: {
							type: "item",
							itemUid: U.target,
						},
					},
				});
				delete config.items[U.source]!.interactions;
				config.items[U.source]!.production = {
					lines: [
						{
							uid: 603,
							title: "Paid step",
							ui: "default",
							runtimeMs: 100,
							input: [
								{
									type: "materials",
									quantity: 1,
									query: {
										selector: {
											type: "item",
											itemUid: U.output,
										},
										distance: "far",
									},
								},
							],
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "move",
									},
								],
							},
						},
					],
				};
				config.spaces[0]!.board = [
					{
						itemUid: U.source,
						x: 0,
						y: 0,
					},
					{
						itemUid: U.blocker,
						x: 1,
						y: 0,
					},
					{
						itemUid: U.output,
						x: 2,
						y: 0,
					},
				];
				const first = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					first.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = first.readCheckpointFn();
				const mover = initial.state.items.find(({ itemUid }) => itemUid === U.source);
				assert.ok(mover);
				expect(
					first.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: mover.id,
							productionUid: 603,
						},
					}).outcome.kind,
				).toBe("ok");
				const paid = first.readCheckpointFn();
				expect(paid.state.items.some(({ itemUid }) => itemUid === U.output)).toBe(false);
				for (const steps of [
					30,
					5,
				]) {
					const reply = first.commandFn({
						op: "simulation.advance",
						payload: {
							steps,
						},
					});
					expect(reply.outcome.kind).toBe("ok");
					expect(
						reply.events.filter(
							(event) =>
								typeof event === "object" &&
								event !== null &&
								Object.getOwnPropertyDescriptor(event, "type")?.value ===
									"item:moved",
						),
					).toEqual([]);
					const blocked = first.readCheckpointFn();
					expect(blocked.state.jobs).toEqual(
						paid.state.jobs.map((job) => ({
							...job,
							remainingMs: 0,
						})),
					);
					expect(blocked.state.items.find(({ id }) => id === mover.id)?.location).toEqual(
						mover.location,
					);
					expect(blocked.identityCursor).toBe(paid.identityCursor);
					expect(blocked.random).toEqual(paid.random);
				}
				const checkpoint = first.readCheckpointFn();
				const resumed = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(resumed.readCheckpointFn()).toEqual(checkpoint);
				const wall = checkpoint.state.items.find(({ itemUid }) => itemUid === U.blocker);
				assert.ok(wall);
				expect(
					resumed.commandFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: wall.id,
								revision: wall.revision,
							},
						},
					}).outcome.kind,
				).toBe("ok");
				const reply = resumed.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const after = resumed.readCheckpointFn();
				expect(after.state.jobs).toEqual([]);
				expect(after.state.items.some(({ itemUid }) => itemUid === U.output)).toBe(false);
				expect(
					after.state.items.find(({ id }) => id === mover.id)?.location.position,
				).toEqual({
					x: 1,
					y: 0,
				});
				expect(resumed.binding.decodeFn(resumed.engine.inspectWorld())).toMatchObject({
					worldIntegrity: true,
				});
			}),
		),
	);
});
