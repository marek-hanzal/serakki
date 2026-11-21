// long-file: 257 lines; one Item activation contract: trigger, Open, refused UI states and invariant failures share one forge fixture.
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { timeConditions } from "~test/condition/support/timeConditions";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx, semanticReferenceFn } from "../support/dropItemFixture";

const C = {
	daytime: 1001,
	nighttime: 1003,
} as const;
/** The forge owns its gate facts here: one true group (daytime) and one false (nighttime). */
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
				conditions: timeConditions({
					daytime: C.daytime,
					daytimeRuleSet: 1002,
					nighttime: C.nighttime,
					nighttimeRuleSet: 1004,
				}).conditions,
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
const fixtureFx = (config: GameConfigSchema.Type, inputs = false) =>
	Effect.gen(function* () {
		const fixture = yield* createDropFixtureFx(config),
			owner = fixture.spawnFn(U.forge, 0);
		const spawnInputsFn = () => {
			for (const [index, uid] of [
				U.water,
				U.water,
				U.water,
				U.tool,
			].entries())
				fixture.spawnFn(uid, index + 1);
		};
		if (inputs) spawnInputsFn();
		return {
			...fixture,
			owner,
			spawnInputsFn,
			activateFn: () =>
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
			watchFn: (boardObservationRevision: number | null = null) =>
				fixture.controlFn("view.set", {
					viewRevision: 1,
					boardObservationRevision,
					detail: {
						watchId: 1,
						target: {
							kind: "instance",
							itemId: owner.id,
						},
					},
				}),
		};
	});

describe("C++ Item activation", () => {
	it.effect(
		"uses trigger independently of presentation and refuses missing material without retained intent and starts only on a new complete attempt",
		() =>
			Effect.gen(function* () {
				const fixture = yield* fixtureFx(configFn());
				expect(fixture.activateFn()).toBe(Skb3.ActivationResult.OpenDetail);
				fixture.resultFn(fixture.advanceFn());
				expect(fixture.readCheckpointFn().state.jobs).toEqual([]);
				fixture.spawnInputsFn();
				fixture.resultFn(fixture.advanceFn());
				expect(fixture.readCheckpointFn().state.jobs).toEqual([]);
				expect(fixture.activateFn()).toBe(Skb3.ActivationResult.Accepted);
				expect(fixture.readCheckpointFn().state.jobs).toHaveLength(1);
				fixture.resultFn(fixture.advanceFn(20));
				const after = fixture.readCheckpointFn();
				expect(after.state.jobs).toEqual([]);
				expect(after.state.items.filter(({ itemUid }) => itemUid === U.water)).toEqual([]);
				expect(after.state.items.filter(({ itemUid }) => itemUid === U.tool)).toHaveLength(
					1,
				);
				// Only Action presentation projects the sole runnable recipe as its primary Action.
				const action = yield* fixtureFx(
					configFn({
						ui: "action",
					}),
					true,
				);
				action.watchFn();
				expect(action.viewFn().detail?.actionLine).toMatchObject({
					productionUid: U.line,
					playReady: true,
				});
			}),
	);
	it.effect("Open never starts Production even when full Production is available", () =>
		Effect.gen(function* () {
			const fixture = yield* fixtureFx(
					configFn({
						ui: "production",
						trigger: "open",
					}),
					true,
				),
				before = fixture.readCheckpointFn();
			fixture.watchFn();
			expect(fixture.viewFn().detail?.lines[0]?.playReady).toBe(true);
			expect(fixture.activateFn()).toBe(Skb3.ActivationResult.OpenDetail);
			expect(fixture.readCheckpointFn()).toEqual(before);
			expect(fixture.viewFn().detail?.actionLine).toBeNull();
		}),
	);
	it.effect.each([
		"absent",
		"hidden",
		"disabled",
		"busy",
	] as const)("opens the authored UI on %s Action without changing canonical state", (scenario) =>
		Effect.gen(function* () {
			const production = configFn().items[U.forge].production!;
			const lineFn = (patch: object) => ({
				...production,
				lines: production.lines.map((line) => ({
					...line,
					...patch,
				})),
			});
			const fixture = yield* fixtureFx(
				configFn(
					{
						absent: {
							trigger: "open" as const,
							production: undefined,
						},
						hidden: {
							production: lineFn({
								visible: C.nighttime,
							}),
						},
						disabled: {
							production: lineFn({
								runWhile: C.nighttime,
							}),
						},
						busy: {},
					}[scenario],
				),
				// Complete inputs leave the authored visibility and Run while gates as the only refusal.
				true,
			);
			if (scenario === "busy")
				expect(fixture.activateFn()).toBe(Skb3.ActivationResult.Accepted);
			const before = fixture.readCheckpointFn();
			expect(fixture.activateFn()).toBe(Skb3.ActivationResult.OpenDetail);
			expect(fixture.readCheckpointFn()).toEqual(before);
			fixture.watchFn(1);
			if (scenario === "absent") expect(fixture.viewFn().detail?.actionLine).toBeNull();
			expect(
				fixture.viewFn().board?.actors.find(({ id }) => id === fixture.owner.id)
					?.shortcutAvailable,
			).toBe(false);
		}),
	);
	it.effect(
		"retires a stale owner and preserves invariant failures instead of disguising them as Open",
		() =>
			Effect.gen(function* () {
				const config = configFn();
				config.items[U.forge].production!.lines[0]!.runWhile = C.daytime;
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
				const fixture = yield* fixtureFx(config),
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
									...semanticReferenceFn(fixture.owner),
									itemUid: 201,
								},
							},
						}),
					),
				).toBe(Skb3.ActivationResult.Stale);
				expect(
					fixture.commandFn({
						op: "ui.item.activate",
						payload: {
							origin: {
								kind: "tool",
							},
							item: semanticReferenceFn(fixture.owner),
						},
					}).outcome,
				).toMatchObject({
					kind: "error",
					error: [
						EngineErrorCode.ItemNotFoundError,
						[
							Skb3.FailureField.itemUid,
							202,
						],
					],
				});
				expect(fixture.readCheckpointFn()).toEqual(before);
			}),
	);
});
