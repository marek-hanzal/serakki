import { Effect } from "effect";
import { expect, it } from "vitest";
import { match } from "ts-pattern";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { timeConditions } from "~test/condition/support/timeConditions";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveQueryMaterialInputsFn } from "~/production-input/fn/resolveQueryMaterialInputsFn";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { projectItemLineInputsFn } from "~/item-detail-read/fn/projectItemLineInputsFn";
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
it("starts overlapping Group and Any/Group/Item recipes with a complete disjoint Board cohort or no consumption", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnItemFx({
				itemUid: U.workshop,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			const [a, b, c] = yield* Effect.forEach(
				[
					G.a,
					G.b,
					G.c,
				],
				(itemUid, index) =>
					spawnItemFx({
						itemUid,
						spaceUid: U.home,
						position: sourceLocation(index + 1, owner.location.space).position,
					}),
			);
			const target = {
				ownerItemId: owner.id,
				productionUid: U.build,
			};
			const runtime = yield* readRuntimeFx();
			const use = definition.production!.lines[0];
			if (use === undefined) throw new Error("Missing material use.");
			const world = resolveQueryMaterialInputsFn({
				...target,
				inputs,
				origin: workshopLocation(owner.location.space),
				runtime,
			});
			const presentation = projectItemLineInputsFn({
				inputs: use.input,
				readiness: world.map(({ resolution }) => resolution),
				paid: false,
			});
			expect(presentation[0]).toMatchObject({
				selector: {
					type: "group",
					groupUid: G.groupA,
				},
			});
			expect(world.map(({ plan }) => plan?.item.map(({ itemId }) => itemId) ?? [])).toEqual([
				[
					b.id,
				],
				[
					c.id,
				],
				[
					a.id,
				],
			]);
			const anyWorld = resolveQueryMaterialInputsFn({
				...target,
				inputs: anyInputs,
				origin: workshopLocation(owner.location.space),
				runtime,
			});
			const anyIds = anyWorld.flatMap(
				({ plan }) => plan?.item.map(({ itemId }) => itemId) ?? [],
			);
			expect(anyWorld.map(({ resolution }) => resolution.ready)).toEqual([
				true,
				true,
				true,
			]);
			expect(anyIds).toHaveLength(3);
			expect(new Set(anyIds)).toEqual(
				new Set([
					a.id,
					b.id,
					c.id,
				]),
			);
			const short = {
				...runtime,
				items: runtime.items.filter(({ id }) => id !== b.id),
			};
			expect(
				yield* Effect.result(
					startLineRuntimeFx({
						...target,
						runtime: short,
					}),
				),
			).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
				},
			});
			expect(short.items.map(({ id }) => id)).toEqual([
				owner.id,
				a.id,
				c.id,
			]);
			const { runtime: started } = yield* startLineRuntimeFx({
				...target,
				runtime,
			});
			expect(started.items.map(({ id }) => id)).toEqual([
				owner.id,
			]);
			expect(runtime.items.map(({ id }) => id)).toEqual([
				owner.id,
				a.id,
				b.id,
				c.id,
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
