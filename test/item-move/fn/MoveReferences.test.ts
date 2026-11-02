import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { configFn, itemFn, lineFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";

it("keeps named Move references on actual counterparty Self through admission, Graph and SQL, including unbound Lines", async () => {
	const move = {
		uid: "m",
		title: "Counterparty profile",
		weight: 1,
		...constantLineConditions,
		target: {
			type: "group",
			group: "Goals",
		},
	};
	const outcomes = [
		{
			weight: 1,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "move",
							moveUid: "m",
							...constantOutcomeConditions,
						},
						{
							type: "move-reroll",
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	];
	const config = prepareGameConfigFn(
		configFn({
			A: itemFn("A", {
				groups: [
					"Goals",
				],
				moves: [
					{
						...move,
						title: "Author trap",
					},
				],
				lines: [
					lineFn("L", {
						outcome: outcomes,
					}),
				],
				interactions: [
					{
						uid: "apply",
						on: "apply",
						selector: {
							type: "item",
							itemUid: "B",
						},
						first: "target",
						receiver: [
							{
								lineUid: "L",
								weight: 1,
							},
						],
					},
				],
			}),
			B: itemFn("B", {
				groups: [
					"Goals",
				],
				moves: [
					move,
				],
			}),
			C: itemFn("C", {
				moves: [
					{
						...move,
						title: "Unbound profile",
					},
				],
				lines: [
					lineFn("U", {
						outcome: outcomes,
					}),
				],
			}),
		}),
	);
	const facts = compileGraphFactsFn(config);
	const actual = readGraphLogicIdFn({
		kind: "move",
		ownerItemUid: "B",
		uid: "m",
	});
	expect(
		facts.edges
			.filter(({ kind }) => kind === "move-reference")
			.map(({ to }) => to)
			.sort(),
	).toEqual(
		[
			actual,
			readGraphLogicIdFn({
				kind: "move",
				ownerItemUid: "C",
				uid: "m",
			}),
		].sort(),
	);
	expect(
		facts.edges.filter(({ kind, from }) => kind === "move-target" && from === actual),
	).toHaveLength(2);
	expect(facts.edges.filter(({ kind }) => kind === "move-condition")).toHaveLength(6);
	expect(
		compileGraphOperationIndexFn(facts).operations.every(({ outputs }) => outputs.length === 0),
	).toBe(true);
	const broken = {
		...config,
		itemById: new Map(config.itemById),
	};
	broken.itemById.set("B", {
		...config.itemById.get("B")!,
		moves: [],
	});
	expect(
		validateConfigReferencesFn({
			config: broken,
			provenance: {
				itemSourceById: new Map(),
			},
		}),
	).toContainEqual(
		expect.objectContaining({
			reference: "move",
			referenceId: "m",
			path: [
				"items",
				"A",
				"lines",
				0,
				"outcome",
				0,
				"roll",
				0,
				"outcome",
				0,
				"moveUid",
			],
		}),
	);
	const sql = await Effect.runPromise(createProjectSqlFx());
	try {
		await Effect.runPromise(
			sql.handleFx({
				requestId: 1,
				kind: "publish",
				source: {
					projectId: "moves",
					revision: 1,
					config,
				},
			}),
		);
		const rows = await Effect.runPromise(
			sql.handleFx({
				requestId: 2,
				kind: "query",
				format: "jsonl",
				params: [],
				query: "SELECT s.subject_item_uid,m.title FROM outcomes o JOIN line_use_subjects s ON s.operation_id=o.operation_id JOIN moves m ON m.owner_item_uid=s.subject_item_uid AND m.uid=o.move_uid WHERE o.type='move' ORDER BY s.subject_item_uid",
			}),
		);
		expect(
			rows
				.trim()
				.split("\n")
				.map((row) => JSON.parse(row)),
		).toEqual([
			{
				subject_item_uid: "B",
				title: "Counterparty profile",
			},
			{
				subject_item_uid: "C",
				title: "Unbound profile",
			},
		]);
	} finally {
		await Effect.runPromise(sql.closeFx);
	}
});
