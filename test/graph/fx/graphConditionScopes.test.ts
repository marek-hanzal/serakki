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
								"wind",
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
								quantity: {
									min: 1,
								},
								mode: "consume",
							},
						],
						outcome: [
							{
								...outputFn("result")[0],
								enable: "global",
								disable: "global",
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												...outputFn("result")[0].roll[0].outcome[0],
												enable: "global",
												disable: "global",
											},
										],
									},
								],
							},
						],
					}),
				],
			}),
			marker: itemFn("marker"),
			result: itemFn("result"),
		},
		{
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
			ruleSets: [
				...constantConditions.ruleSets,
				{
					uid: "scope",
					title: "Marker scopes",
					rules: [
						{
							type: "exists",
							query: queryFn("marker", "spaces"),
						},
						{
							type: "exists",
							query: queryFn("marker", "any"),
						},
					],
				},
			],
			conditions: [
				...constantConditions.conditions,
				{
					uid: "global",
					title: "Global marker",
					ruleSets: [
						{
							ruleSetUid: "scope",
						},
					],
				},
				{
					uid: "local",
					title: "Local marker",
					ruleSets: [
						{
							ruleSetUid: "scope",
						},
					],
				},
			],
		},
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
			from: "ruleset:scope",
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
			"condition:condition:never",
			"disable",
		],
		[
			"condition:global",
			"enable",
		],
		[
			"condition:condition:never",
			"hide",
		],
		[
			"condition:local",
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
		"enable Condition: Global marker [condition:global]",
	);
	expect(flow.flows?.[0]?.steps[0]?.evidence.facts).toContain(
		"Influence 1: Wind [influence:wind]",
	);
	const bound = await Effect.runPromise(
		published.discoveryFx({
			kind: "operations",
			participant: "influence:wind",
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
			nodeId: "influence:wind",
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
			from: "influence:wind",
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
			participant: "condition:global",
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
			outcomeConditionField: "disable",
		},
		{
			alternative: false,
			outcomeConditionField: "enable",
		},
		{
			alternative: false,
			outcomeConditionField: "disable",
		},
		{
			alternative: false,
			outcomeConditionField: "enable",
		},
	]);
	expect(
		await Effect.runPromise(
			published.discoveryFx({
				kind: "flow",
				from: "condition:global",
				to: "item:result",
			}),
		),
	).toMatchObject({
		status: "no",
		flows: [],
	});
});
