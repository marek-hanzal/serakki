import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx, semanticReferenceFn } from "../support/dropItemFixture";
const chargeUid = 201;
const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	counters: [
		{
			uid: chargeUid,
			title: "Charge",
		},
	],
	items: Object.fromEntries(
		Object.entries(base.items).map(([uid, item]) => [
			uid,
			{
				...item,
				trigger: item.uid === U.forge ? "action" : item.trigger,
				counters: [
					{
						uid: chargeUid,
						initial: 0,
						min: 0,
						max: 10,
					},
				],
				...(item.production === undefined
					? {}
					: {
							production: {
								...item.production,
								lines: item.production.lines.map((line) => ({
									...line,
									input: [],
									runWhile: undefined,
								})),
							},
						}),
			},
		]),
	),
});

for (const item of Object.values(config.items))
	item.interval = [
		{
			uid: 300 + item.uid,
			intervalMs: 100,
			type: "sequence",
			outcome: [
				{
					type: "counter",
					counterUid: chargeUid,
					delta: 1,
				},
			],
		},
	];
const locationFn = (space: number, x: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
describe("Board Item semantic identity", () => {
	it("admits a preceding Counter change but rechecks relocation inside the original C++ command", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(config),
						owner = fixture.spawnFn(U.forge, 0),
						old = semanticReferenceFn(owner);
					fixture.resultFn(
						fixture.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}),
					);
					expect(
						fixture.resultFn(
							fixture.commandFn({
								op: "ui.item.activate",
								payload: {
									origin: {
										kind: "tool",
									},
									item: old,
								},
							}),
						),
					).toBe(Skb3.ActivationResult.Accepted);
					const queued = fixture.readCheckpointFn();
					expect(queued.state.items.find(({ id }) => id === owner.id)?.revision).not.toBe(
						owner.revision,
					);
					expect(queued.state.jobs).toHaveLength(1);
					const second = fixture.spawnFn(U.forge, 1);
					fixture.resultFn(
						fixture.commandFn({
							op: "studio.relocateItem",
							payload: {
								itemId: second.id,
								location: locationFn(second.location.space, 4),
							},
						}),
					);
					expect(
						fixture.resultFn(
							fixture.commandFn({
								op: "ui.item.activate",
								payload: {
									origin: {
										kind: "tool",
									},
									item: semanticReferenceFn(second),
								},
							}),
						),
					).toBe(Skb3.ActivationResult.Stale);
					expect(
						fixture
							.readCheckpointFn()
							.state.jobs.some(({ ownerItemId }) => ownerItemId === second.id),
					).toBe(false);
				}),
			),
		);
	});
	it("selects and applies a held drop after preceding source and target Counter changes in one commit", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(config),
						source = fixture.spawnFn(U.water, 0),
						target = fixture.spawnFn(U.tool, 1),
						sourceReference = semanticReferenceFn(source);
					fixture.resultFn(
						fixture.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}),
					);
					expect(
						fixture.resultFn(
							fixture.commandFn({
								op: "ui.interaction.start",
								payload: {
									interactionId: 1,
									origin: {
										kind: "tool",
									},
									source: sourceReference,
								},
							}),
						),
					).toBe(true);
					const selected = {
						kind: "slot",
						location: target.location,
						occupant: {
							itemId: target.id,
							itemUid: target.itemUid,
						},
					};
					fixture.controlFn("interaction.target", {
						interactionId: 1,
						targetRevision: 1,
						target: selected,
					});
					expect(fixture.viewFn().interaction).toMatchObject({
						preview: {
							kind: "swap",
						},
					});
					const before = fixture.readCheckpointFn();
					fixture.resultFn(
						fixture.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}),
					);
					const reply = fixture.commandFn({
						op: "ui.interaction.execute",
						payload: {
							kind: "active",
							interactionId: 1,
							target: selected,
						},
					});
					expect(fixture.resultFn(reply)).toMatchObject({
						kind: Skb3.DropKind.swap,
					});
					const after = fixture.readCheckpointFn();
					expect(after.sequence).toBe(before.sequence + 2);
					expect(after.state.items.find(({ id }) => id === source.id)).toMatchObject({
						location: target.location,
						counters: {
							[chargeUid]: {
								min: 0,
								max: 10,
								value: 1,
							},
						},
					});
					expect(after.state.items.find(({ id }) => id === source.id)).not.toHaveProperty(
						"itemHoldId",
					);
					expect(after.state.items.find(({ id }) => id === target.id)).toMatchObject({
						location: source.location,
						counters: {
							[chargeUid]: {
								min: 0,
								max: 10,
								value: 2,
							},
						},
					});
					expect(reply.events.map((event) => Reflect.get(Object(event), "type"))).toEqual(
						[
							"item:swapped",
						],
					);
				}),
			),
		);
	});
	it("deletes semantic intent after a Counter update while strict removal rejects the old revision", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(config),
						semantic = fixture.spawnFn(U.water, 0),
						exact = fixture.spawnFn(U.water, 1);
					fixture.resultFn(
						fixture.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}),
					);
					fixture.resultFn(
						fixture.commandFn({
							op: "ui.cheat.removeItem",
							payload: {
								origin: {
									kind: "board",
									boardEpoch: 0,
								},
								item: semanticReferenceFn(semantic),
							},
						}),
					);
					expect(
						fixture.commandFn({
							op: "cheat.removeItem",
							payload: {
								origin: {
									kind: "tool",
								},
								item: {
									itemId: exact.id,
									revision: exact.revision,
								},
							},
						}).outcome,
					).toMatchObject({
						kind: "error",
						error: expect.arrayContaining([
							EngineErrorCode.RevisionConflictError,
						]),
					});
					const state = fixture.readCheckpointFn().state;
					expect(state.items.some(({ id }) => id === semantic.id)).toBe(false);
					expect(
						state.items.find(({ id }) => id === exact.id)?.counters?.[chargeUid]?.value,
					).toBe(1);
				}),
			),
		);
	});
	it("rejects wrong identity, definition and cell references without acquiring a hold or deleting another Item", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(config),
						source = fixture.spawnFn(U.water, 0),
						target = fixture.spawnFn(U.tool, 1),
						reference = semanticReferenceFn(source),
						before = fixture.readCheckpointFn();
					for (const stale of [
						{
							...reference,
							itemId: 99999,
						},
						{
							...reference,
							itemUid: U.tool,
						},
						{
							...reference,
							location: locationFn(source.location.space, 3),
						},
					]) {
						expect(
							fixture.resultFn(
								fixture.commandFn({
									op: "interaction.hold",
									payload: stale,
								}),
							),
						).toBeNull();
						expect(
							fixture.resultFn(
								fixture.commandFn({
									op: "ui.item.activate",
									payload: {
										origin: {
											kind: "tool",
										},
										item: stale,
									},
								}),
							),
						).toBe(Skb3.ActivationResult.Stale);
						expect(
							fixture.commandFn({
								op: "ui.cheat.removeItem",
								payload: {
									origin: {
										kind: "board",
										boardEpoch: 0,
									},
									item: stale,
								},
							}).outcome,
						).toMatchObject({
							kind: "error",
							error: expect.arrayContaining([
								EngineErrorCode.BoardItemReferenceConflictError,
							]),
						});
						expect(
							fixture.dropFn({
								kind: "semantic",
								source: stale,
								target: {
									kind: "slot",
									location: target.location,
									occupant: {
										itemId: target.id,
										itemUid: target.itemUid,
									},
								},
							}).result,
						).toMatchObject({
							kind: "reject",
							reason: "stale-source",
						});
					}
					expect(fixture.readCheckpointFn()).toEqual(before);
					fixture.resultFn(
						fixture.commandFn({
							op: "studio.relocateItem",
							payload: {
								itemId: target.id,
								location: locationFn(target.location.space, 4),
							},
						}),
					);
					const relocated = fixture.readCheckpointFn();
					expect(
						fixture.dropFn({
							kind: "semantic",
							source: reference,
							target: {
								kind: "slot",
								location: target.location,
								occupant: {
									itemId: target.id,
									itemUid: target.itemUid,
								},
							},
						}).result,
					).toMatchObject({
						kind: "reject",
						reason: "stale-target",
					});
					expect(fixture.readCheckpointFn()).toEqual(relocated);
				}),
			),
		);
	});
});
