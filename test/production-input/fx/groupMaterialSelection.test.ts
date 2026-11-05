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
import { planLineInputAutofillFx } from "~/production-input/fx/planLineInputAutofillFx";
import { autofillLineInputsRuntimeFx } from "~/production-input/fx/autofillLineInputsRuntimeFx";
import { advanceDeliveriesRuntimeFx } from "~/production-delivery/fx/advanceDeliveriesRuntimeFx";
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
					line: {
						...production.line,
						input: [
							"A",
							"B",
							"C",
						].map((group) => ({
							type: "materials",
							mode: "consume",
							quantity: 1,
							query: {
								distance: "any",
								selector: {
									type: "group",
									group,
								},
							},
						})),
					},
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
const inputs = owner.production!.lines[0]?.line.input;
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

it("satisfies overlapping group requirements with disjoint identities through world selection, delivery and stored readiness", () => {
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
				materialSource: "world",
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
				materialSource: "world",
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
			const plan = yield* planLineInputAutofillFx({
				...target,
				runtime,
			});
			expect(plan.entry).toEqual([
				{
					inputIndex: 0,
					sourceItemId: "b",
				},
				{
					inputIndex: 1,
					sourceItemId: "c",
				},
				{
					inputIndex: 2,
					sourceItemId: "a",
				},
			]);
			expect(plan.remainingMissingQuantity).toBe(0);
			const short = yield* planLineInputAutofillFx({
				...target,
				runtime: {
					...runtime,
					items: runtime.items.filter(({ id }) => id !== "b"),
				},
			});
			expect(short.remainingMissingQuantity).toBe(1);
			expect(new Set(short.entry.map(({ sourceItemId }) => sourceItemId)).size).toBe(
				short.entry.length,
			);
			const admitted = yield* autofillLineInputsRuntimeFx({
				...target,
				runtime,
			});
			expect(admitted.result.scheduledQuantity).toBe(3);
			let delivered = admitted.runtime;
			for (let step = 0; step < 30; step++)
				delivered = (yield* advanceDeliveriesRuntimeFx(delivered)).runtime;
			const anyStored = yield* resolveLineInputsFx({
				...target,
				inputs: anyInputs,
				origin: workshopLocation,
				runtime: delivered,
			});
			expect(anyStored.map(({ resolution }) => resolution.ready)).toEqual([
				true,
				true,
				true,
			]);
			const stored = yield* resolveLineInputsFx({
				...target,
				inputs,
				origin: workshopLocation,
				runtime: delivered,
			});
			expect(stored.map(({ resolution }) => resolution.ready)).toEqual([
				true,
				true,
				true,
			]);
			expect(
				stored.map(({ plan }) =>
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
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
