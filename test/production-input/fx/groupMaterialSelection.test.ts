import { Effect } from "effect";
import { expect, it } from "vitest";
import { match } from "ts-pattern";
import {
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveQueryMaterialInputsFn } from "~/production-input/fn/resolveQueryMaterialInputsFn";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { projectItemLineInputsFn } from "~/item-detail-read/fn/projectItemLineInputsFn";

const { workshop, water, stone } = inputRuntimeTestConfig.items;
if (workshop === undefined || water === undefined || stone === undefined)
	throw new Error("Missing material fixture.");
const config = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
	items: {
		workshop: {
			...workshop,
			production: {
				...workshop.production!,
				lines: workshop.production!.lines.map((production) => ({
					...production,
					input: [
						"A",
						"B",
						"C",
					].map((group) => ({
						type: "materials",
						quantity: 1,
						query: {
							distance: "any",
							selector: {
								type: "group",
								groupUid: group,
							},
						},
					})),
					uid: production.uid,
				})),
			},
		},
		a: {
			...water,
			uid: "a",
			groups: [
				"A",
				"B",
				"C",
			],
		},
		b: {
			...stone,
			uid: "b",
			groups: [
				"A",
			],
		},
		c: {
			...stone,
			uid: "c",
			groups: [
				"B",
				"C",
			],
		},
	},
	groups: [
		{
			uid: "A",
			title: "A",
		},
		{
			uid: "B",
			title: "B",
		},
		{
			uid: "C",
			title: "C",
		},
	],
});
const owner = config.items.workshop;
if (owner === undefined) throw new Error("Missing material owner.");
const inputs = owner.production!.lines[0]?.input;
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
				itemUid: "a",
			}))
			.otherwise(() => input.query.selector),
	},
}));
const target = {
	ownerItemId: "owner",
	productionUid: "line:workshop:build",
};

it("starts overlapping Group and Any/Group/Item recipes with a complete disjoint Board cohort or no consumption", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "workshop",
				location: workshopLocation,
			});
			for (const [index, itemUid] of [
				"a",
				"b",
				"c",
			].entries())
				yield* spawnItemFx({
					id: itemUid,
					itemUid,
					location: sourceLocation(index + 1),
				});
			const runtime = yield* readRuntimeFx();
			const use = (owner.production?.lines ?? [])[0];
			if (use === undefined) throw new Error("Missing material use.");
			const world = resolveQueryMaterialInputsFn({
				...target,
				inputs,
				origin: workshopLocation,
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
					groupUid: "A",
				},
			});
			expect(world.map(({ plan }) => plan?.item.map(({ itemId }) => itemId) ?? [])).toEqual([
				[
					"b",
				],
				[
					"c",
				],
				[
					"a",
				],
			]);
			const anyWorld = resolveQueryMaterialInputsFn({
				...target,
				inputs: anyInputs,
				origin: workshopLocation,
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
					"a",
					"b",
					"c",
				]),
			);
			const short = {
				...runtime,
				items: runtime.items.filter(({ id }) => id !== "b"),
				groups: [
					{
						uid: "A",
						title: "A",
					},
					{
						uid: "B",
						title: "B",
					},
					{
						uid: "C",
						title: "C",
					},
				],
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
				"owner",
				"a",
				"c",
			]);
			const { runtime: started } = yield* startLineRuntimeFx({
				...target,
				runtime,
			});
			expect(started.items.map(({ id }) => id)).toEqual([
				"owner",
			]);
			expect(runtime.items.map(({ id }) => id)).toEqual([
				"owner",
				"a",
				"b",
				"c",
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
