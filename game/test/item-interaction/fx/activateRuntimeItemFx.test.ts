import { Skb2 } from "~/engine-worker/constant/Skb2";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx, semanticReferenceFn } from "../support/dropItemFixture";
const configFn = (patch: Partial<ItemSchema.Type> = {}) => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.forge]: {
				...forge,
				ui: "detail",
				trigger: "action",
				production: {
					...forge.production,
					lines: forge.production!.lines.map((line) => ({
						...line,
						runWhile: undefined,
					})),
				},
				...patch,
			},
		},
	});
};

describe("C++ Item activation", () => {
	it("uses trigger independently of presentation and refuses missing material without retained intent and starts only on a new complete attempt", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(configFn()),
						owner = fixture.spawnFn(U.forge, 0),
						activateFn = () =>
							fixture.resultFn(
								fixture.commandFn({
									op: "ui.item.activate",
									payload: {
										origin: {
											kind: "tool",
										},
										item: semanticReferenceFn(owner),
									},
								}),
							);
					expect(activateFn()).toBe(Skb2.ActivationResult.OpenDetail);
					fixture.resultFn(
						fixture.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}),
					);
					expect(fixture.readCheckpointFn().state.jobs).toEqual([]);
					for (const [index, uid] of [
						U.water,
						U.water,
						U.water,
						U.tool,
					].entries())
						fixture.spawnFn(uid, index + 1);
					fixture.resultFn(
						fixture.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}),
					);
					expect(fixture.readCheckpointFn().state.jobs).toEqual([]);
					expect(activateFn()).toBe(Skb2.ActivationResult.Accepted);
					expect(fixture.readCheckpointFn().state.jobs).toHaveLength(1);
					fixture.resultFn(
						fixture.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 20,
							},
						}),
					);
					const after = fixture.readCheckpointFn();
					expect(after.state.jobs).toEqual([]);
					expect(after.state.items.filter(({ itemUid }) => itemUid === U.water)).toEqual(
						[],
					);
					expect(
						after.state.items.filter(({ itemUid }) => itemUid === U.tool),
					).toHaveLength(1);
				}),
			),
		);
	});
	it("Open never starts Production even when full Production is available", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(
							configFn({
								ui: "production",
								trigger: "open",
							}),
						),
						owner = fixture.spawnFn(U.forge, 0),
						before = fixture.readCheckpointFn();
					expect(
						fixture.resultFn(
							fixture.commandFn({
								op: "ui.item.activate",
								payload: {
									origin: {
										kind: "tool",
									},
									item: semanticReferenceFn(owner),
								},
							}),
						),
					).toBe(Skb2.ActivationResult.OpenDetail);
					expect(fixture.readCheckpointFn()).toEqual(before);
					fixture.controlFn("view.set", {
						viewRevision: 1,
						boardObservationRevision: null,
						detail: {
							watchId: 1,
							target: {
								kind: "instance",
								itemId: owner.id,
							},
						},
					});
					expect(fixture.viewFn().detail?.actionLine).toBeNull();
				}),
			),
		);
	});
	it("opens the authored UI on absent, hidden, disabled or busy Action without changing canonical state", async () => {
		const production = configFn().items[U.forge].production!;
		for (const [scenario, patch] of [
			[
				"absent",
				{
					trigger: "open",
					production: undefined,
				},
			],
			[
				"hidden",
				{
					production: {
						...production,
						lines: production.lines.map((line) => ({
							...line,
							visible: 1003,
						})),
					},
				},
			],
			[
				"disabled",
				{
					production: {
						...production,
						lines: production.lines.map((line) => ({
							...line,
							runWhile: 1003,
						})),
					},
				},
			],
			[
				"busy",
				{},
			],
		] as const) {
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const fixture = yield* createDropFixtureFx(configFn(patch)),
							owner = fixture.spawnFn(U.forge, 0),
							activateFn = () =>
								fixture.resultFn(
									fixture.commandFn({
										op: "ui.item.activate",
										payload: {
											origin: {
												kind: "tool",
											},
											item: semanticReferenceFn(owner),
										},
									}),
								);
						if (scenario === "busy") {
							for (const [index, uid] of [
								U.water,
								U.water,
								U.water,
								U.tool,
							].entries())
								fixture.spawnFn(uid, index + 1);
							expect(activateFn()).toBe(Skb2.ActivationResult.Accepted);
						}
						const before = fixture.readCheckpointFn();
						expect(activateFn(), scenario).toBe(Skb2.ActivationResult.OpenDetail);
						expect(fixture.readCheckpointFn(), scenario).toEqual(before);
						fixture.controlFn("view.set", {
							viewRevision: 1,
							boardObservationRevision: 1,
							detail: {
								watchId: 1,
								target: {
									kind: "instance",
									itemId: owner.id,
								},
							},
						});
						if (scenario === "absent")
							expect(fixture.viewFn().detail?.actionLine).toBeNull();
						expect(
							fixture.viewFn().board?.actors.find(({ id }) => id === owner.id)
								?.shortcutAvailable,
						).toBe(false);
					}),
				),
			);
		}
	});
	it("retires a stale owner and preserves invariant failures instead of disguising them as Open", async () => {
		const config = configFn();
		config.items[U.forge].production!.lines[0]!.runWhile = 1001;
		for (const condition of config.items[U.forge].conditions)
			if (condition.root.type === "group")
				condition.root.children = [
					{
						type: "range",
						min: 1,
						not: false,
						query: {
							selector: {
								type: "item",
								itemUid: 202,
							},
							distance: "any",
						},
					},
				];
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(config),
						owner = fixture.spawnFn(U.forge, 0),
						before = fixture.readCheckpointFn();
					expect(
						fixture.resultFn(
							fixture.commandFn({
								op: "ui.item.activate",
								payload: {
									origin: {
										kind: "tool",
									},
									item: {
										...semanticReferenceFn(owner),
										itemUid: 201,
									},
								},
							}),
						),
					).toBe(Skb2.ActivationResult.Stale);
					expect(
						fixture.commandFn({
							op: "ui.item.activate",
							payload: {
								origin: {
									kind: "tool",
								},
								item: semanticReferenceFn(owner),
							},
						}).outcome,
					).toMatchObject({
						kind: "error",
						error: [
							EngineErrorCode.ItemNotFoundError,
							[
								Skb2.FailureField.itemUid,
								202,
							],
						],
					});
					expect(fixture.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	});
});
