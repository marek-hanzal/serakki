// long-file: 515 lines; one player-hold owner: held work, obstacles, Space and ancestor lifetime, readiness witnesses and save exclusion share its fixture.
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createDropFixtureFx } from "../support/dropItemFixture";
import { configFn, HoldTestUids as H } from "./ItemHold.test/fixture";

describe("player Item hold", () => {
	it.effect(
		"credits paid work and consumes Interval pulses without executing held actions or catching up",
		() =>
			Effect.gen(function* () {
				const config = configFn();
				config.counters = [
					{
						uid: H.charge,
						title: "Charge",
					},
				];
				config.items[U.source].ui = "production";
				config.items[U.source].counters = [
					{
						uid: H.charge,
						initial: 0,
						max: 100,
					},
				];
				config.items[U.source].interval = [
					{
						uid: H.pulse,
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid: H.charge,
								delta: 1,
							},
						],
					},
				];
				config.items[U.source].production = {
					lines: [
						{
							uid: H.work,
							title: "Work",
							ui: "default",
							runtimeMs: 100,
							input: [],
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "item",
										subject: "item",
										itemUid: U.output,
										quantity: {
											min: 1,
											max: 1,
										},
										placement: "drop",
									},
								],
							},
						},
					],
				};
				const fixture = yield* createDropFixtureFx(config),
					source = fixture.spawnFn(U.source, 0);
				fixture.resultFn(fixture.startLineFn(source.id, H.work));
				const hold = fixture.holdFn(source);
				fixture.resultFn(fixture.advanceFn(2));
				const held = fixture.readCheckpointFn();
				expect(held.state.items[0]).toMatchObject({
					location: source.location,
					itemHoldId: hold.holdId,
					counters: {
						[H.charge]: {
							max: 100,
							value: 0,
						},
					},
					schedule: {
						[H.pulse]: {
							remainingMs: 100,
						},
					},
				});
				expect(held.state.items.some(({ itemUid }) => itemUid === U.output)).toBe(false);
				expect(held.state.jobs).toMatchObject([
					{
						remainingMs: 0,
					},
				]);
				fixture.controlFn("view.set", {
					viewRevision: 1,
					boardObservationRevision: null,
					detail: {
						watchId: 1,
						target: {
							kind: "instance",
							itemId: source.id,
						},
					},
				});
				expect(fixture.viewFn().detail?.lines[0]).toMatchObject({
					enabled: false,
					playReady: false,
					controls: {
						canCancel: false,
					},
					work: {
						status: "awaiting-outcome",
					},
				});
				fixture.resultFn(
					fixture.commandFn({
						op: "interaction.release",
						payload: hold,
					}),
				);
				fixture.resultFn(fixture.advanceFn());
				const released = fixture.readCheckpointFn();
				expect(released.state.jobs).toEqual([]);
				expect(
					released.state.items.filter(({ itemUid }) => itemUid === U.output),
				).toHaveLength(1);
				expect(
					released.state.items.find(({ id }) => id === source.id)?.counters?.[H.charge]
						?.value,
				).toBe(1);
				const next = fixture.holdFn(source);
				expect(fixture.viewFn().detail?.lines[0]).toMatchObject({
					enabled: false,
					playReady: false,
					controls: {
						canCancel: false,
					},
				});
				fixture.resultFn(
					fixture.commandFn({
						op: "interaction.release",
						payload: next,
					}),
				);
			}),
	);
	it.effect(
		"keeps held targets as obstacles, rejects both interaction participants and restores availability after release",
		() =>
			Effect.gen(function* () {
				const config = configFn();
				for (const space of config.spaces) {
					space.width = 2;
					space.height = 1;
				}
				config.items[U.source].interval = [
					{
						uid: H.pulse,
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "move",
								target: {
									type: "item",
									itemUid: U.target,
								},
							},
						],
					},
				];
				const fixture = yield* createDropFixtureFx(config),
					source = fixture.spawnFn(U.source, 0),
					target = fixture.spawnFn(U.target, 1),
					hold = fixture.holdFn(target);
				const before = fixture.readCheckpointFn();
				for (const [incoming, receiver] of [
					[
						source,
						target,
					],
					[
						target,
						source,
					],
				]) {
					expect(
						fixture.commandFn({
							op: "internal.applyReceive",
							payload: {
								sourceItemId: incoming!.id,
								sourceRevision: incoming!.revision,
								targetItemId: receiver!.id,
								targetRevision: receiver!.revision,
							},
						}).outcome,
					).toMatchObject({
						kind: "error",
						error: [
							EngineErrorCode.ItemHeldError,
							[
								Skb3.FailureField.itemId,
								target.id,
							],
						],
					});
					expect(fixture.readCheckpointFn()).toEqual(before);
				}
				fixture.resultFn(fixture.advanceFn());
				expect(
					fixture.readCheckpointFn().state.items.map(({ location }) => location),
				).toEqual(before.state.items.map(({ location }) => location));
				fixture.resultFn(
					fixture.commandFn({
						op: "interaction.release",
						payload: hold,
					}),
				);
				fixture.resultFn(fixture.advanceFn());
				expect(
					fixture.readCheckpointFn().state.items.map(({ itemUid }) => itemUid),
				).toEqual([
					U.result,
				]);
			}),
	);
	it.effect("lets Space lifetime destroy a held identity and makes its late release inert", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(configFn()),
				target = fixture.spawnFn(U.target, 1),
				hold = fixture.holdFn(target);
			fixture.resultFn(
				fixture.commandFn({
					op: "studio.resetSpace",
					payload: {
						space: target.location.space,
						spaceUid: U.home,
					},
				}),
			);
			const reset = fixture.readCheckpointFn();
			expect(reset.state.items).toEqual([]);
			fixture.resultFn(
				fixture.commandFn({
					op: "interaction.release",
					payload: hold,
				}),
			);
			expect(fixture.readCheckpointFn()).toEqual(reset);
		}),
	);
	it.effect(
		"preserves Range and Pattern witnesses while excluding held material from readiness and payment",
		() =>
			Effect.gen(function* () {
				const config = configFn();
				config.counters = [
					{
						uid: H.charge,
						title: "Charge",
					},
				];
				config.items[U.source].conditions = [
					{
						uid: H.presence,
						title: "Presence",
						root: {
							type: "group",
							uid: H.both,
							title: "Both",
							operator: "and",
							children: [
								{
									type: "range",
									not: false,
									query: {
										selector: {
											type: "item",
											itemUid: U.target,
										},
										distance: "spaces",
									},
									min: 1,
									max: 1,
								},
								{
									type: "pattern",
									not: false,
									cells: [
										{
											dx: 1,
											dy: 0,
											expect: {
												type: "item",
												itemUid: U.target,
											},
										},
									],
								},
							],
						},
					},
				];
				config.items[U.source].production = {
					lines: [
						{
							uid: H.consume,
							title: "Consume",
							ui: "default",
							runtimeMs: 100,
							input: [
								{
									type: "materials",
									query: {
										selector: {
											type: "item",
											itemUid: U.target,
										},
										distance: "any",
									},
									quantity: 1,
								},
							],
							outcome: {
								type: "sequence",
								outcome: [],
							},
						},
					],
				};
				config.items[U.source].ui = "production";
				config.items[U.source].production!.lines[0]!.available = H.presence;
				const fixture = yield* createDropFixtureFx(config),
					source = fixture.spawnFn(U.source, 0),
					target = fixture.spawnFn(U.target, 1),
					hold = fixture.holdFn(target);
				fixture.controlFn("view.set", {
					viewRevision: 1,
					boardObservationRevision: null,
					detail: {
						watchId: 1,
						target: {
							kind: "instance",
							itemId: source.id,
						},
					},
				});
				const line = fixture.viewFn().detail?.lines[0];
				expect(line).toMatchObject({
					productionUid: H.consume,
					enabled: true,
					playReady: false,
					inputs: [
						{
							inputIndex: 0,
							availableQuantity: 0,
							ready: false,
							paid: false,
						},
					],
				});
				expect(line).not.toHaveProperty("blockingHint");
				const before = fixture.readCheckpointFn();
				expect(fixture.startLineFn(source.id, H.consume).outcome).toMatchObject({
					kind: "error",
					error: expect.arrayContaining([
						EngineErrorCode.LineRunUnavailableError,
					]),
				});
				expect(fixture.readCheckpointFn()).toEqual(before);
				fixture.resultFn(
					fixture.commandFn({
						op: "interaction.release",
						payload: hold,
					}),
				);
				expect(fixture.viewFn().detail?.lines[0]?.playReady).toBe(true);
				fixture.resultFn(fixture.startLineFn(source.id, H.consume));
				expect(
					fixture.readCheckpointFn().state.items.some(({ id }) => id === target.id),
				).toBe(false);
			}),
	);
	it.effect(
		"keeps owned room work independent and lets ancestor cleanup retire a held descendant",
		() =>
			Effect.gen(function* () {
				const config = configFn();
				config.counters = [
					{
						uid: H.charge,
						title: "Charge",
					},
				];
				config.items[U.target].counters = [
					{
						uid: H.charge,
						initial: 0,
						max: 10,
					},
				];
				config.items[U.target].interval = [
					{
						uid: H.pulse,
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid: H.charge,
								delta: 1,
							},
						],
					},
				];
				const setup = yield* createDropFixtureFx(config),
					ancestor = setup.spawnFn(U.source, 0),
					checkpoint = setup.readCheckpointFn(),
					space = ++checkpoint.identityCursor;
				checkpoint.state.spaces.push({
					id: space,
					ownerId: ancestor.id,
					creatingDef: U.room9,
					activeDef: U.room9,
				});
				const child = {
					id: ++checkpoint.identityCursor,
					revision: ++checkpoint.identityCursor,
					itemUid: U.target,
					location: {
						space,
						position: {
							x: 1,
							y: 0,
						},
					},
					counters: {
						[H.charge]: {
							value: 0,
							max: 10,
						},
					},
					schedule: {
						[H.pulse]: {
							remainingMs: 100,
						},
					},
				};
				checkpoint.state.items.push(child);
				checkpoint.state.currentSpace = space;
				const fixture = yield* createDropFixtureFx(config, checkpoint),
					hold = fixture.holdFn(ancestor);
				fixture.resultFn(fixture.advanceFn());
				expect(
					fixture.readCheckpointFn().state.items.find(({ id }) => id === child.id)
						?.counters?.[H.charge]?.value,
				).toBe(1);
				fixture.resultFn(
					fixture.commandFn({
						op: "interaction.release",
						payload: hold,
					}),
				);
				const childHold = fixture.holdFn(child);
				fixture.resultFn(
					fixture.commandFn({
						op: "studio.showSpace",
						payload: {
							space: ancestor.location.space,
						},
					}),
				);
				fixture.resultFn(fixture.removeFn(ancestor.id));
				fixture.resultFn(
					fixture.commandFn({
						op: "interaction.release",
						payload: childHold,
					}),
				);
				expect(fixture.readCheckpointFn().state.items).toEqual([]);
				expect(fixture.readCheckpointFn().state.spaces.some(({ id }) => id === space)).toBe(
					false,
				);
			}),
	);
	it.effect("never restores a pointer hold from a save", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(configFn()),
				source = fixture.spawnFn(U.source, 0),
				hold = fixture.holdFn(source),
				checkpoint = fixture.readCheckpointFn();
			expect(checkpoint.state.items[0]?.itemHoldId).toBe(hold.holdId);
			const savable = CheckpointSchema.parse(
				fixture.binding.decodeFn(
					fixture.engine.query(
						fixture.binding.encodeFn({
							op: Skb3.Query["checkpoint.save"],
							payload: {},
						}),
					),
				),
			);
			expect(savable.state.items[0]).not.toHaveProperty("itemHoldId");
			expect(fixture.readCheckpointFn()).toEqual(checkpoint);
			const restored = yield* createDropFixtureFx(configFn(), savable);
			expect(restored.readCheckpointFn().state.items[0]?.itemHoldId).toBeUndefined();
			expect(restored.readCheckpointFn().identityCursor).toBe(checkpoint.identityCursor);
			expect(restored.readCheckpointFn().random).toEqual(checkpoint.random);
		}),
	);
});
