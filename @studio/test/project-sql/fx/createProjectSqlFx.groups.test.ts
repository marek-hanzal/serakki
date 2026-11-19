import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectSqlFx } from "~studio/project-sql/fx/createProjectSqlFx";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
} from "~test/graph/fn/compileGraphFactsFn.test/fixtures";

it("retains authored group selectors separately from expanded definition membership and outputs", async () => {
	const selector = {
		type: "group",
		groupUid: 7201,
	};
	const config = prepareGameConfigFn(
		configFn(
			{
				101: itemFn(101, {
					title: "A",
					production: {
						lines: [
							lineFn(501, {
								title: "L",
								description: "L",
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
									roll: outputFn(104).sets[0].roll,
								},
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
					interactions: [
						{
							uid: 9001,
							on: "apply" as const,
							selector: selector,
							dragged: {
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
														type: "remove",
													},
												],
											},
										],
									},
								],
							},
							receiver: {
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
														type: "replace",
														itemUid: 104,
													},
												],
											},
										],
									},
								],
							},
						},
					],
				}),
				102: itemFn(102, {
					title: "B",
					groups: [
						7201,
					],
				}),
				103: itemFn(103, {
					title: "C",
					groups: [
						7201,
					],
				}),
				104: itemFn(104, {
					title: "D",
				}),
			},
			{
				groups: [
					{
						uid: 7201,
						title: "Pigments",
					},
				],
			},
		),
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
				query: `SELECT i.selector_type,i.item_uid,i.group_uid,i.distance,m.selector_type AS interaction_selector_type,m.selector_item_uid,m.selector_group_uid,m.interaction_on,
			(SELECT count(*) FROM item_groups) AS memberships,
			(SELECT count(*) FROM line_inputs) AS inputs,
			(SELECT count(*) FROM interactions) AS interactions,
			(SELECT count(*) FROM graph_edges WHERE kind='line-material') AS material_participants,
			(SELECT count(*) FROM graph_operations) AS operations,
			(SELECT count(*) FROM outcomes) AS outcomes,
 (SELECT count(*) FROM outcomes WHERE outcome_form='roll') AS direct_outcomes,
 (SELECT outcome_form FROM lines WHERE uid=501) AS line_outcome_form,
 (SELECT json_extract(json,'$.outcome.type') FROM lines WHERE uid=501) AS authored_outcome_form
			FROM line_inputs i CROSS JOIN interactions m`,
			}),
		);
		expect(JSON.parse(result)).toEqual({
			selector_type: "group",
			item_uid: null,
			group_uid: 7201,
			distance: "close",
			interaction_selector_type: "group",
			selector_item_uid: null,
			selector_group_uid: 7201,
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
					7201,
				],
				query: "SELECT item_uid,membership_index,source_json FROM item_groups WHERE group_uid=? ORDER BY item_uid",
			}),
		);
		expect(members.split("\n").map((row) => JSON.parse(row))).toEqual([
			{
				item_uid: 102,
				membership_index: 0,
				source_json: JSON.stringify([
					"items",
					102,
					"groups",
					0,
				]),
			},
			{
				item_uid: 103,
				membership_index: 0,
				source_json: JSON.stringify([
					"items",
					103,
					"groups",
					0,
				]),
			},
		]);
		const itemById = new Map(config.itemById);
		const item = itemById.get(101)!;
		itemById.set(101, {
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
						groups: [
							{
								uid: 7201,
								title: "Pigments",
							},
						],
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
				query: "SELECT selector_type,selector_item_uid,selector_group_uid,interaction_on,(SELECT count(*) FROM interactions) AS headers,(SELECT count(*) FROM graph_edges WHERE kind='interaction-selector' AND json_extract(json,'$.annotations.selector.type')='any') AS participants FROM interactions",
			}),
		);
		expect(JSON.parse(anyRow)).toEqual({
			selector_type: "any",
			selector_item_uid: null,
			selector_group_uid: null,
			interaction_on: "receive",
			headers: 1,
			participants: 12,
		});
	} finally {
		await Effect.runPromise(owner.closeFx);
	}
});
