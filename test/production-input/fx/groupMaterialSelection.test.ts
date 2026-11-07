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
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { resolveLineInputsFx } from "~/production-input/fx/resolveLineInputsFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";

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
								group,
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
});
const owner = config.items.workshop;
if (owner === undefined) throw new Error("Missing material owner.");
const inputs = owner.production!.lines[0]?.input;
if (inputs === undefined) throw new Error("Missing material inputs.");
const anyInputs = inputs.map((input, index) =>
	input.type === "materials"
		? {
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
			}
		: input,
);
const target = {
	ownerItemId: "owner",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:workshop:build",
	}),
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
			const use = readItemLineUsesFn({
				item: owner,
			})[0];
			if (use === undefined) throw new Error("Missing material use.");
			const presentation = yield* readItemLineInputsFx({
				ownerItemId: target.ownerItemId,
				runtime,
				line: use,
			});
			expect(presentation[0]).toMatchObject({
				type: "materials",
				selector: {
					type: "group",
					group: "A",
				},
			});
			const world = yield* resolveLineInputsFx({
				...target,
				inputs,
				origin: workshopLocation,
				runtime,
			});
			expect(
				world.map(({ plan }) =>
					plan?.type === "materials" ? plan.item.map(({ itemId }) => itemId) : [],
				),
			).toEqual([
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
			const anyWorld = yield* resolveLineInputsFx({
				...target,
				inputs: anyInputs,
				origin: workshopLocation,
				runtime,
			});
			const anyIds = anyWorld.flatMap(({ plan }) =>
				plan?.type === "materials" ? plan.item.map(({ itemId }) => itemId) : [],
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
			const [, started] = yield* startLineRuntimeFx({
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
