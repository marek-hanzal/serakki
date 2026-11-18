import { Effect } from "effect";
import { expect, it } from "vitest";
import { match } from "ts-pattern";
import { z } from "zod";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const G = {
	a: 701,
	b: 702,
	c: 703,
	groupA: 801,
	groupB: 802,
	groupC: 803,
} as const;
const workshop = inputRuntimeTestConfig.items[U.workshop];
const water = inputRuntimeTestConfig.items[U.water];
const stone = inputRuntimeTestConfig.items[U.stone];
if (workshop === undefined || water === undefined || stone === undefined)
	throw new Error("Missing material fixture.");
const config = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
	items: {
		[U.workshop]: {
			...workshop,
			production: {
				...workshop.production!,
				lines: workshop.production!.lines.map((production) => ({
					...production,
					input: [
						G.groupA,
						G.groupB,
						G.groupC,
					].map((groupUid) => ({
						type: "materials",
						quantity: 1,
						query: {
							distance: "any",
							selector: {
								type: "group",
								groupUid,
							},
						},
					})),
					uid: production.uid,
				})),
			},
		},
		[G.a]: {
			...water,
			...timeConditions({
				daytime: 2101,
				daytimeRuleSet: 2102,
				nighttime: 2103,
				nighttimeRuleSet: 2104,
			}),
			uid: G.a,
			groups: [
				G.groupA,
				G.groupB,
				G.groupC,
			],
		},
		[G.b]: {
			...stone,
			...timeConditions({
				daytime: 2201,
				daytimeRuleSet: 2202,
				nighttime: 2203,
				nighttimeRuleSet: 2204,
			}),
			uid: G.b,
			groups: [
				G.groupA,
			],
		},
		[G.c]: {
			...stone,
			...timeConditions({
				daytime: 2301,
				daytimeRuleSet: 2302,
				nighttime: 2303,
				nighttimeRuleSet: 2304,
			}),
			uid: G.c,
			groups: [
				G.groupB,
				G.groupC,
			],
		},
	},
	groups: [
		{
			uid: G.groupA,
			title: "A",
		},
		{
			uid: G.groupB,
			title: "B",
		},
		{
			uid: G.groupC,
			title: "C",
		},
	],
});
const definition = config.items[U.workshop];
if (definition === undefined) throw new Error("Missing material owner.");
const inputs = definition.production!.lines[0]?.input;
if (inputs === undefined) throw new Error("Missing material inputs.");
const anyInputs = inputs.map((input, index) => ({
	...input,
	query: {
		...input.query,
		selector: match(index)
			.with(0, () => ({
				type: "any" as const,
			}))
			.with(2, () => ({
				type: "item" as const,
				itemUid: G.a,
			}))
			.otherwise(() => input.query.selector),
	},
}));

it("starts overlapping Group and Any/Group/Item recipes with a complete disjoint Board cohort or no consumption", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				for (const selected of [
					inputs,
					anyInputs,
				]) {
					const current = structuredClone(config);
					const line = current.items[U.workshop].production!.lines[0];
					if (line === undefined) throw new Error("Group fixture lost its recipe.");
					line.input = selected;
					const home = current.spaces.find(({ uid }) => uid === U.home);
					if (home === undefined) throw new Error("Group fixture lost its Board.");
					home.board = [
						{
							itemUid: U.workshop,
							x: 0,
							y: 0,
						},
						...(
							[
								G.a,
								G.b,
								G.c,
							] as const
						).map((itemUid, index) => ({
							itemUid,
							x: index + 1,
							y: 0,
						})),
					];
					const prepared = prepareGameConfigFn(current);
					const engine = yield* createEngineFixtureFx({
						config: prepared,
					});
					expect(
						engine.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
					const initial = engine.readCheckpointFn();
					const owner = initial.state.items.find(({ itemUid }) => itemUid === U.workshop);
					const a = initial.state.items.find(({ itemUid }) => itemUid === G.a);
					const b = initial.state.items.find(({ itemUid }) => itemUid === G.b);
					const c = initial.state.items.find(({ itemUid }) => itemUid === G.c);
					if (
						owner === undefined ||
						a === undefined ||
						b === undefined ||
						c === undefined
					)
						throw new Error("Group sources are absent.");
					const target = {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						productionUid: U.build,
					};
					const short = {
						...initial,
						state: {
							...initial.state,
							items: initial.state.items.filter(({ id }) => id !== b.id),
						},
					};
					const shortage = yield* createEngineFixtureFx({
						config: prepared,
						initial: {
							kind: "restore",
							checkpoint: short,
						},
					});
					const refused = shortage.commandFn({
						op: "production.start",
						payload: target,
					});
					expect(refused.outcome.kind).toBe("error");
					expect(refused.events).toEqual([]);
					expect(shortage.readCheckpointFn()).toEqual(short);
					const started = engine.commandFn({
						op: "production.start",
						payload: target,
					});
					expect(started.outcome.kind).toBe("ok");
					expect(engine.readCheckpointFn().state.items.map(({ id }) => id)).toEqual([
						owner.id,
					]);
					expect(engine.readCheckpointFn().state.jobs).toHaveLength(1);
					const consumption = z
						.array(
							z
								.object({
									type: z.string(),
								})
								.catchall(z.unknown()),
						)
						.parse(started.events)
						.filter(({ type }) => type === "item:consumed")
						.map(({ sourceItemId }) => sourceItemId);
					expect(consumption).toHaveLength(3);
					expect(new Set(consumption)).toEqual(
						new Set([
							a.id,
							b.id,
							c.id,
						]),
					);
					if (selected === inputs)
						expect(consumption).toEqual([
							b.id,
							c.id,
							a.id,
						]);
					expect(initial.state.items).toHaveLength(4);
				}
			}),
		),
	);
});
