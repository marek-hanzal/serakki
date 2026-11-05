import { Effect } from "effect";
import { expect, it } from "vitest";

import { configFn, itemFn, lineFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { assertConditionReferencesFx } from "~/project-authoring/fx/assertConditionReferencesFx";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";

it("keeps direct Move targets distinct from actual counterparty Self through admission, deletion, Graph and SQL", async () => {
	const outcomesFn = (target: SelectorSchema.Type) =>
		OutcomeTableSchema.parse({
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "move",
									target,
								},
							],
						},
					],
				},
			],
		});
	const config = prepareGameConfigFn(
		configFn({
			A: itemFn("A", {
				groups: [
					"Goals",
				],

				interactions: [
					{
						uid: "apply",
						on: "apply",
						selector: {
							type: "item",
							itemUid: "B",
						},
						receiver: [
							{
								line: lineFn("L", {
									outcome: outcomesFn({
										type: "item",
										itemUid: "B",
									}),
								}),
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
			}),
			C: itemFn("C", {
				interval: {
					intervalMs: 100,
					lines: [
						lineFn("U", {
							outcome: outcomesFn({
								type: "group",
								group: "Goals",
							}),
						}),
					].map((line) => ({
						line,
						weight: 1,
					})),
				},
			}),
		}),
	);
	const facts = compileGraphFactsFn(config);
	expect(
		facts.edges
			.filter(({ kind }) => kind === "move-outcome")
			.map(({ to }) => to)
			.sort(),
	).toEqual([
		"item:B",
		"item:C",
	]);
	const targets = facts.edges.filter(({ kind }) => kind === "move-target");
	expect(
		targets
			.map(({ from, to }) => [
				from,
				to,
			])
			.sort(),
	).toEqual([
		[
			"item:A",
			"item:B",
		],
		[
			"item:C",
			"item:A",
		],
		[
			"item:C",
			"item:B",
		],
	]);
	expect(targets.every(({ operationId }) => operationId !== undefined)).toBe(true);
	const index = compileGraphOperationIndexFn(facts);
	expect(index.operations.every(({ outputs }) => outputs.length === 0)).toBe(true);
	for (const edge of targets)
		expect(index.participants).toContainEqual(
			expect.objectContaining({
				operationId: edge.operationId,
				nodeId: edge.to,
				role: "reference",
			}),
		);
	const targetPath = [
		"items",
		"A",
		"interactions",
		0,
		"receiver",
		0,
		"line",
		"outcome",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"target",
		"itemUid",
	];
	const broken = {
		...config,
		itemById: new Map(config.itemById),
	};
	broken.itemById.delete("B");
	expect(
		validateConfigReferencesFn({
			config: broken,
			provenance: {
				itemSourceById: new Map(),
			},
		}),
	).toContainEqual(
		expect.objectContaining({
			reference: "item",
			referenceId: "B",
			path: targetPath,
		}),
	);
	await expect(
		Effect.runPromise(assertConditionReferencesFx(broken, "upsert-item")),
	).rejects.toBeInstanceOf(ProjectRepositoryError);
	expect(
		readDeleteBlockersFn({
			config,
			itemUid: "B",
		}),
	).toContainEqual(
		expect.objectContaining({
			path: targetPath,
			forceDeletable: false,
		}),
	);
	const sql = await Effect.runPromise(createProjectSqlFx());
	try {
		await Effect.runPromise(
			sql.handleFx({
				requestId: 1,
				kind: "publish",
				source: {
					projectId: "movement",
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
				query: "SELECT s.subject_item_uid,o.move_selector_type,o.move_item_uid,o.move_group_name,l.source_json AS line_source,il.source_json AS candidate_source FROM outcomes o JOIN line_use_subjects s ON s.operation_id=o.operation_id JOIN graph_operations g ON g.id=o.operation_id JOIN lines l ON l.uid=g.line_uid LEFT JOIN interaction_lines il ON il.owner_item_uid=l.item_uid AND il.line_uid=l.uid WHERE o.type='move' ORDER BY s.subject_item_uid",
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
				move_selector_type: "item",
				move_item_uid: "B",
				move_group_name: null,
				line_source: JSON.stringify([
					"items",
					"A",
					"interactions",
					0,
					"receiver",
					0,
					"line",
				]),
				candidate_source: JSON.stringify([
					"items",
					"A",
					"interactions",
					0,
					"receiver",
					0,
				]),
			},
			{
				subject_item_uid: "C",
				move_selector_type: "group",
				move_item_uid: null,
				move_group_name: "Goals",
				line_source: JSON.stringify([
					"items",
					"C",
					"interval",
					"lines",
					0,
					"line",
				]),
				candidate_source: null,
			},
		]);
	} finally {
		await Effect.runPromise(sql.closeFx);
	}
});
