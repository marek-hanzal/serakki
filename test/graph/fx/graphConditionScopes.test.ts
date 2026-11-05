import { readGraphInfluenceIdFn } from "~/graph/fn/readGraphInfluenceIdFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { constantProductionConditions } from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { constantConditions } from "~test/condition/support/constantConditions";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("publishes RuleSet query scope separately from Line gates while inputs stay Board-local", async () => {
	const config = configFn(
		{
			owner: itemFn("owner", {
				conditions: [
					...constantConditions.conditions,
					{
						uid: "global",
						title: "Global marker",
						ruleSets: [
							{
								uid: "scope",
								title: "Marker scopes",
								rules: [
									{
										type: "range",
										min: 1,
										query: queryFn("marker", "spaces"),
									},
									{
										type: "range",
										min: 1,
										query: queryFn("marker", "any"),
									},
								],
								not: false,
							},
						],
					},
					{
						uid: "local",
						title: "Local marker",
						ruleSets: [
							{
								uid: "scope:2:0",
								title: "Marker scopes",
								rules: [
									{
										type: "range",
										min: 1,
										query: queryFn("marker", "spaces"),
									},
									{
										type: "range",
										min: 1,
										query: queryFn("marker", "any"),
									},
								],
								not: false,
							},
						],
					},
				],

				production: {
					maxQueueSize: 1,
					lines: [
						{
							...constantProductionConditions,
							uid: "production:produce",
							lineUid: "produce",
							runtimeMs: 30000,
							show: "local",
							influences: [
								{
									uid: "wind",
									title: "Wind",
									conditionUid: "global",
									modifier: {
										type: "duration-adjustment",
										adjustMs: 500,
									},
								},
							],
						},
					],
				},
				lines: [
					lineFn("produce", {
						enable: "global",

						input: [
							{
								type: "materials",
								query: queryFn("marker", "any"),
								quantity: 1,
								mode: "consume",
							},
						],
						outcome: {
							type: "roll-set",
							sets: [
								{
									...outputFn("result").sets[0],
									enable: "global",
									disable: "global",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													...outputFn("result").sets[0].roll[0]
														.outcome[0],
													enable: "global",
													disable: "global",
												},
											],
										},
									],
								},
							],
						},
					}),
				],
			}),
			marker: itemFn("marker"),
			result: itemFn("result"),
		},
		{},
	);
	const graph = await Effect.runPromise(createProjectGraphFx());
	const published = await Effect.runPromise(
		graph.publishFx({
			...projectFn([]),
			config: prepareGameConfigFn(config),
		}),
	);
	const discovery = await Effect.runPromise(
		published.discoveryFx({
			kind: "connections",
			from: "item:owner",
			to: "item:marker",
		}),
	);
	expect(
		discovery.edges.map(({ kind, metadata }) => ({
			kind,
			distance: metadata.distance,
			boardLocal: metadata.boardLocal,
		})),
	).toEqual([
		{
			kind: "line-material",
			distance: "any",
			boardLocal: true,
		},
	]);
	const references = await Effect.runPromise(
		published.discoveryFx({
			kind: "connections",
			from: readGraphLogicIdFn({
				kind: "ruleset",
				ownerItemUid: "owner",
				uid: "scope",
			}),
			to: "item:marker",
		}),
	);
	expect(
		references.edges.map(({ kind, metadata }) => ({
			kind,
			distance: metadata.distance,
			boardLocal: metadata.boardLocal,
		})),
	).toEqual([
		{
			kind: "rule-reference",
			distance: "spaces",
			boardLocal: false,
		},
		{
			kind: "rule-reference",
			distance: "any",
			boardLocal: true,
		},
	]);
	const gates = await Effect.runPromise(
		published.discoveryFx({
			kind: "connections",
			from: "item:owner",
			kinds: [
				"line-condition",
			],
		}),
	);
	expect(
		gates.edges.map(({ to, metadata }) => [
			to,
			metadata.conditionField,
		]),
	).toEqual([
		[
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "owner",
				uid: "condition:never",
			}),
			"disable",
		],
		[
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "owner",
				uid: "global",
			}),
			"enable",
		],
		[
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "owner",
				uid: "condition:never",
			}),
			"hide",
		],
		[
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "owner",
				uid: "local",
			}),
			"show",
		],
	]);
	const flow = await Effect.runPromise(
		published.discoveryFx({
			kind: "flow",
			from: "item:owner",
			to: "item:result",
		}),
	);
	expect(flow.flows?.[0]?.steps[0]?.evidence.facts).toContain(
		"enable Condition: Global marker [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "owner",
					uid: "global",
				}),
			) +
			"]" +
			"",
	);
	expect(flow.flows?.[0]?.steps[0]?.evidence.facts).toContain(
		"Influence 1: Wind [" +
			JSON.stringify(
				readGraphInfluenceIdFn({
					consumer: {
						type: "production",
						uid: "production:produce",
					},
					ownerItemUid: "owner",
					uid: "wind",
				}),
			) +
			"]" +
			"",
	);
	const bound = await Effect.runPromise(
		published.discoveryFx({
			kind: "operations",
			participant: readGraphInfluenceIdFn({
				consumer: {
					type: "production",
					uid: "production:produce",
				},
				ownerItemUid: "owner",
				uid: "wind",
			}),
			role: "reference",
		}),
	);
	expect(bound.operations).toMatchObject([
		{
			kind: "line",
			lineUid: "produce",
			runtimeSeconds: 30,
		},
	]);
	expect(bound.matches).toMatchObject([
		{
			nodeId: readGraphInfluenceIdFn({
				consumer: {
					type: "production",
					uid: "production:produce",
				},
				ownerItemUid: "owner",
				uid: "wind",
			}),
			role: "reference",
			edgeKind: "line-influence",
			metadata: {
				influenceIndex: 0,
			},
		},
	]);
	const influenceFlow = await Effect.runPromise(
		published.discoveryFx({
			kind: "flow",
			from: readGraphInfluenceIdFn({
				consumer: {
					type: "production",
					uid: "production:produce",
				},
				ownerItemUid: "owner",
				uid: "wind",
			}),
			to: "item:result",
		}),
	);
	expect(influenceFlow).toMatchObject({
		status: "no",
		flows: [],
	});
	const outcomeReferences = await Effect.runPromise(
		published.discoveryFx({
			kind: "operations",
			participant: readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: "owner",
				uid: "global",
			}),
			role: "reference",
		}),
	);
	expect(outcomeReferences.operations).toHaveLength(1);
	expect(
		outcomeReferences.matches
			?.filter(
				({ edgeKind }) =>
					edgeKind === "outcome-set-condition" || edgeKind === "outcome-condition",
			)
			.map(({ metadata }) => metadata),
	).toEqual([
		{
			alternative: false,
			outcomeForm: "roll-set",
			outcomeConditionField: "disable",
		},
		{
			alternative: false,
			outcomeForm: "roll-set",
			outcomeConditionField: "enable",
		},
		{
			alternative: false,
			outcomeForm: "roll-set",
			chance: 1,
			outcomeConditionField: "disable",
		},
		{
			alternative: false,
			outcomeForm: "roll-set",
			chance: 1,
			outcomeConditionField: "enable",
		},
	]);
	expect(
		await Effect.runPromise(
			published.discoveryFx({
				kind: "flow",
				from: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: "owner",
					uid: "global",
				}),
				to: "item:result",
			}),
		),
	).toMatchObject({
		status: "no",
		flows: [],
	});
});
