import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
} from "~test/graph/fn/compileGraphFactsFn.test/fixtures";

it("retains authored group selectors separately from expanded definition membership and outputs", async () => {
	const selector = {
		type: "group",
		group: "Pigments",
	};
	const config = prepareGameConfigFn(
		configFn({
			A: itemFn("A", {
				lines: [
					...[
						lineFn("L", {
							input: [
								{
									type: "materials",
									query: {
										selector,
										distance: "close",
									},
									quantity: 1,
								},
							],
							outcome: {
								type: "roll",
								...constantOutcomeConditions,
								roll: outputFn("D").sets[0].roll,
							},
						}),
					],
					{
						uid: "interaction-line:f80e11681e372cb23b14dcc7:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "replace",
													itemUid: "D",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: "interaction-line:f80e11681e372cb23b14dcc7:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
				],
				interactions: [
					{
						uid: "interaction:f80e11681e372cb23b14dcc7",
						on: "apply" as const,
						selector: selector,
						dragged: [
							{
								lineUid: "interaction-line:f80e11681e372cb23b14dcc7:dragged",
								weight: 1,
							},
						],
						receiver: [
							{
								lineUid: "interaction-line:f80e11681e372cb23b14dcc7:target",
								weight: 1,
							},
						],
					},
				],
			}),
			B: itemFn("B", {
				groups: [
					"Pigments",
				],
			}),
			C: itemFn("C", {
				groups: [
					"Pigments",
				],
			}),
			D: itemFn("D"),
		}),
	);
	const owner = await Effect.runPromise(createProjectSqlFx());
	try {
		await Effect.runPromise(
			owner.handleFx({
				requestId: 1,
				kind: "publish",
				source: {
					projectId: "test",
					revision: 1,
					config,
				},
			}),
		);
		const result = await Effect.runPromise(
			owner.handleFx({
				requestId: 2,
				kind: "query",
				format: "jsonl",
				params: [],
				query: `SELECT i.selector_type,i.item_uid,i.group_name,i.distance,m.selector_type AS interaction_selector_type,m.selector_item_uid,m.selector_group_name,m.interaction_on,
			(SELECT count(*) FROM item_groups) AS memberships,
			(SELECT count(*) FROM line_inputs) AS inputs,
			(SELECT count(*) FROM interactions) AS interactions,
			(SELECT count(*) FROM graph_edges WHERE kind='line-material') AS material_participants,
			(SELECT count(*) FROM graph_operations) AS operations,
			(SELECT count(*) FROM outcomes) AS outcomes,
 (SELECT count(*) FROM outcomes WHERE outcome_form='roll') AS direct_outcomes,
 (SELECT outcome_form FROM lines WHERE uid='L') AS line_outcome_form,
 (SELECT json_extract(json,'$.outcome.type') FROM lines WHERE uid='L') AS authored_outcome_form
			FROM line_inputs i CROSS JOIN interactions m`,
			}),
		);
		expect(JSON.parse(result)).toEqual({
			selector_type: "group",
			item_uid: null,
			group_name: "Pigments",
			distance: "close",
			interaction_selector_type: "group",
			selector_item_uid: null,
			selector_group_name: "Pigments",
			interaction_on: "apply",
			memberships: 2,
			inputs: 1,
			interactions: 1,
			material_participants: 2,
			operations: 4,
			outcomes: 3,
			direct_outcomes: 1,
			line_outcome_form: "roll",
			authored_outcome_form: "roll",
		});
		const members = await Effect.runPromise(
			owner.handleFx({
				requestId: 3,
				kind: "query",
				format: "jsonl",
				params: [
					"Pigments",
				],
				query: "SELECT item_uid,membership_index,source_json FROM item_groups WHERE group_name=? ORDER BY item_uid",
			}),
		);
		expect(members.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				item_uid: "B",
				membership_index: 0,
				source_json: JSON.stringify([
					"items",
					"B",
					"groups",
					0,
				]),
			},
			{
				item_uid: "C",
				membership_index: 0,
				source_json: JSON.stringify([
					"items",
					"C",
					"groups",
					0,
				]),
			},
		]);
		const itemById = new Map(config.itemById);
		const item = itemById.get("A")!;
		itemById.set("A", {
			...item,
			interactions: [
				{
					...item.interactions![0]!,
					on: "receive",
					selector: {
						type: "any",
					},
				},
			],
		});
		await Effect.runPromise(
			owner.handleFx({
				requestId: 4,
				kind: "publish",
				source: {
					projectId: "test",
					revision: 2,
					config: {
						...config,
						itemById,
					},
				},
			}),
		);
		const anyRow = await Effect.runPromise(
			owner.handleFx({
				requestId: 5,
				kind: "query",
				format: "jsonl",
				params: [],
				query: "SELECT selector_type,selector_item_uid,selector_group_name,interaction_on,(SELECT count(*) FROM interactions) AS headers,(SELECT count(*) FROM graph_edges WHERE kind='interaction-selector' AND json_extract(json,'$.annotations.selector.type')='any') AS participants FROM interactions",
			}),
		);
		expect(JSON.parse(anyRow)).toEqual({
			selector_type: "any",
			selector_item_uid: null,
			selector_group_name: null,
			interaction_on: "receive",
			headers: 1,
			participants: 12,
		});
	} finally {
		await Effect.runPromise(owner.closeFx);
	}
});
