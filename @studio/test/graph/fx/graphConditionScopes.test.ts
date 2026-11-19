import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";

import { Effect } from "effect";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { timeConditions } from "~test/condition/support/timeConditions";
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
			116: itemFn(116, {
				title: "owner",
				conditions: [
					...timeConditions({
						daytime: 100464,
						daytimeRuleSet: 100465,
						nighttime: 100466,
						nighttimeRuleSet: 100467,
					}).conditions,
					{
						uid: 2008,
						title: "Global marker",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: 3107,
							title: "Marker scopes",
							children: [
								{
									type: "range",
									min: 1,
									query: queryFn(112, "spaces"),
								},
								{
									type: "range",
									min: 1,
									query: queryFn(112, "any"),
								},
							],
							not: false,
						},
					},
					{
						uid: 2013,
						title: "Local marker",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: 3108,
							title: "Marker scopes",
							children: [
								{
									type: "range",
									min: 1,
									query: queryFn(112, "spaces"),
								},
								{
									type: "range",
									min: 1,
									query: queryFn(112, "any"),
								},
							],
							not: false,
						},
					},
				],

				production: {
					lines: [
						{
							...lineFn(522, {
								title: "produce",
								description: "produce",
								input: [
									{
										type: "materials",
										query: queryFn(112, "any"),
										quantity: 1,
									},
								],
								outcome: {
									type: "roll-set",
									sets: [
										{
											...outputFn(123).sets[0],
											available: 2008,
											roll: [
												{
													chance: 1,
													outcome: [
														{
															...outputFn(123).sets[0].roll[0]
																.outcome[0],
															available: 2008,
														},
													],
												},
											],
										},
									],
								},
							}),
							uid: 523,
							runWhile: 2008,
							runtimeMs: 30000,
							visible: 2013,
						},
					],
				},
			}),
			112: itemFn(112, {
				title: "marker",
			}),
			123: itemFn(123, {
				title: "result",
			}),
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
			from: "item:116",
			to: "item:112",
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
				ownerItemUid: 116,
				uid: 3107,
			}),
			to: "item:112",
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
			from: "item:116",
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
				ownerItemUid: 116,
				uid: 2008,
			}),
			"runWhile",
		],
		[
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: 116,
				uid: 2013,
			}),
			"visible",
		],
	]);
	const flow = await Effect.runPromise(
		published.discoveryFx({
			kind: "flow",
			from: "item:116",
			to: "item:123",
		}),
	);
	expect(flow.flows?.[0]?.steps[0]?.evidence.facts).toContain(
		"Run while Condition (start and continuation): Global marker [" +
			JSON.stringify(
				readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: 116,
					uid: 2008,
				}),
			) +
			"]" +
			"",
	);
	expect(
		flow.flows?.[0]?.steps[0]?.evidence.facts.some(
			(fact) => fact.includes("runtimeSeconds=30") && fact.includes("Production;"),
		),
	).toBe(true);
	const outcomeReferences = await Effect.runPromise(
		published.discoveryFx({
			kind: "operations",
			participant: readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: 116,
				uid: 2008,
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
			outcomeConditionField: "available",
		},
		{
			alternative: false,
			outcomeForm: "roll-set",
			chance: 1,
			outcomeConditionField: "available",
		},
	]);
	expect(
		await Effect.runPromise(
			published.discoveryFx({
				kind: "flow",
				from: readGraphLogicIdFn({
					kind: "condition",
					ownerItemUid: 116,
					uid: 2008,
				}),
				to: "item:123",
			}),
		),
	).toMatchObject({
		status: "no",
		flows: [],
	});
});
