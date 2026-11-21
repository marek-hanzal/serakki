import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { JobTestUids, outputJobConfigFn } from "~test/production-job/support/jobTestConfig";

const C = {
	ordered: 201,
	toolCraft: 202,
	bonus: 203,
	product: 204,
	result: 205,
	orderedLine: 301,
	toolLine: 302,
	toolCondition: 401,
} as const;
const dropFn = (itemUid: number) => ({
	subject: "item" as const,
	type: "item" as const,
	itemUid,
	placement: "drop" as const,
	quantity: {
		min: 1,
		max: 1,
	},
});
/** A craft owner removes itself before its authored outputs drop. */
const craftLineFn = (uid: number, outputs: readonly number[], runWhile?: number) => ({
	production: {
		lines: [
			{
				uid,
				title: `line-${uid}`,
				input: [],
				runWhile,
				runtimeMs: 200,
				outcome: {
					type: "sequence" as const,
					outcome: [
						{
							type: "remove" as const,
						},
						...outputs.map(dropFn),
					],
				},
			},
		],
	},
});
const config = outputJobConfigFn({
	items: [
		{
			uid: C.ordered,
			...craftLineFn(C.orderedLine, [
				C.bonus,
				C.result,
			]),
		},
		{
			uid: C.toolCraft,
			conditions: [
				{
					uid: C.toolCondition,
					title: "Tool",
					root: {
						type: "range",
						min: 1,
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: JobTestUids.tool,
							},
						},
					},
				},
			],
			...craftLineFn(
				C.toolLine,
				[
					C.product,
				],
				C.toolCondition,
			),
		},
		{
			uid: C.bonus,
		},
		{
			uid: C.product,
		},
		{
			uid: C.result,
		},
	],
});

it.effect.each([
	{
		title: "preserves the Board tool while later authored output uses the removed owner's cell",
		itemUid: C.toolCraft,
		line: C.toolLine,
		tool: true,
	},
	{
		title: "places ordered craft output from the departed owner's origin",
		itemUid: C.ordered,
		line: C.orderedLine,
		tool: false,
	},
])("$title", ({ itemUid, line, tool }) =>
	Effect.gen(function* () {
		const authored = structuredClone(config);
		const home = authored.spaces.find(({ uid }) => uid === JobTestUids.home);
		if (home === undefined) throw new Error("Craft fixture lost its home.");
		home.board = [
			{
				itemUid,
				x: 0,
				y: 0,
			},
			...(tool
				? [
						{
							itemUid: JobTestUids.tool,
							x: 1,
							y: 0,
						},
					]
				: []),
		];
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(authored),
		});
		const initial = engine.readCheckpointFn();
		const owner = initial.state.items.find((item) => item.itemUid === itemUid);
		if (owner === undefined) throw new Error("Craft fixture lost its owner.");
		engine.resultFn(engine.startLineFn(owner.id, line));
		engine.resultFn(engine.advanceFn(2));
		const completed = engine.readCheckpointFn();
		expect(completed.state.jobs).toEqual([]);
		expect(completed.state.items.some(({ id }) => id === owner.id)).toBe(false);
		if (tool) {
			expect(
				completed.state.items.find(({ itemUid }) => itemUid === C.product)?.location,
			).toEqual(owner.location);
			expect(
				completed.state.items.find(({ itemUid }) => itemUid === JobTestUids.tool),
			).toEqual(initial.state.items.find(({ itemUid }) => itemUid === JobTestUids.tool));
		} else {
			expect(
				completed.state.items.find(({ itemUid }) => itemUid === C.bonus)?.location,
			).toEqual(owner.location);
			expect(completed.state.items.some(({ itemUid }) => itemUid === C.result)).toBe(true);
		}
	}),
);
