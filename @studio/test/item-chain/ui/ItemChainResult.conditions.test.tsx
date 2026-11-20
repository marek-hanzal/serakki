// @vitest-environment jsdom
import { conditions } from "./ItemChainResult.test/fixture";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { ItemChainResult } from "~studio/item-chain/ui/ItemChainResult";

it("keeps use, set and Order conditions in their exact Item namespace and shows Production inputs", () => {
	const owners = [
		{
			kind: "item",
			id: "item:101",
			logic: {
				ownerItemUid: 101,
			},
			source: [
				"items",
				101,
			],
			to: "./items/$itemUid/detail/$sectionId",
			params: {
				itemUid: 101,
			},
		},
	] as const;
	const query = {
		selector: {
			type: "item",
			itemUid: 102,
		},
		distance: "any",
	} as const;
	const outcome = OutcomeSchema.parse({
		available: 1101,
		type: "order",
		productionUid: 603,
		target: {
			type: "query",
			itemUid: query.selector.itemUid,
			distance: query.distance,
		},
	});
	const line = ProductionLineSchema.parse({
		runtimeMs: 0,
		uid: 601,
		title: "World recipe",
		input: [
			{
				type: "materials",
				query,
				quantity: 1,
			},
		],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					available: 1101,
					weight: 1,
					roll: [
						{
							chance: 1,
							outcome: [
								outcome,
							],
						},
					],
				},
			],
		},
	});
	const result: GraphResult = {
		projectId: "project",
		revision: 1,
		status: "yes",
		truncated: false,
		reasons: [],
		expansions: 2,
		nodes: [
			{
				id: "item:102",
				kind: "item",
				title: "B",
				missing: false,
				source: [
					"items",
					102,
				],
			},
			...owners.flatMap((owner) => [
				{
					id: owner.id,
					kind: owner.kind,
					title: owner.id,
					missing: false,
					source: owner.source,
				},
				...conditions.map((condition, index) => ({
					id: readGraphLogicIdFn({
						kind: "condition",
						...owner.logic,
						uid: condition.uid,
					}),
					kind: "condition" as const,
					title: condition.title,
					...owner.logic,
					localUid: condition.uid,
					missing: false,
					source: [
						...owner.source,
						"conditions",
						index,
					],
				})),
			]),
		],
		edges: owners.map(
			(owner) =>
				({
					id: owner.kind,
					from: owner.id,
					to: "item:102",
					kind: "order-outcome",
					operationId: owner.kind,
					source: [
						...owner.source,
						"lines",
						0,
						"outcome",
						"sets",
						0,
						"roll",
						0,
						"outcome",
						0,
					],
					annotations: {
						setIndex: 0,
						setWeight: 1,
						rollIndex: 0,
						chance: 1,
						outcomeIndex: 0,
						outcome,
					},
				}) satisfies GraphEdge,
		),
		paths: [],
		operations: owners.map(
			(owner): GraphOperation => ({
				id: owner.kind,
				kind: "line",
				owner: owner.id,
				source: [
					...owner.source,
					"production",
					"lines",
					0,
				],
				selfItemUids: [
					owner.logic.ownerItemUid,
				],
				data: {
					...line,
					uid: 604,
					runtimeMs: 1000,
					runWhile: 1101,
				},
			}),
		),
	};
	const container = document.createElement("div");
	container.innerHTML = renderToStaticMarkup(
		<ItemChainResult
			itemUid={101}
			result={result}
		/>,
	);
	for (const owner of owners) {
		const operation = container.querySelector(`[data-operation-id="${owner.kind}"]`);
		const set = operation?.querySelector('[data-ui="StudioChainOutputSet"]');
		const scopes = [
			operation?.querySelector("dl"),
			set?.children[1],
			set?.querySelector('[data-ui="StudioChainRelationship"]')?.lastElementChild,
		];
		const expectedIds = conditions.slice(0, 1).map(({ uid }) =>
			readGraphLogicIdFn({
				kind: "condition",
				...owner.logic,
				uid,
			}),
		);
		for (const scope of scopes) {
			const references = [
				...(scope?.querySelectorAll("[data-node-id]") ?? []),
			];
			expect(references.map((reference) => reference.getAttribute("data-node-id"))).toEqual(
				expectedIds,
			);
			for (const [index, reference] of references.entries()) {
				const link = reference.querySelector("a");
				expect(link?.textContent).toBe(conditions[index].title);
				expect(link?.getAttribute("data-to")).toBe(owner.to);
				expect(JSON.parse(link?.getAttribute("data-params") ?? "null")).toEqual({
					projectId: "project",
					...owner.params,
					sectionId: "conditions",
				});
				expect(JSON.parse(link?.getAttribute("data-search") ?? "null")).toEqual({
					conditionUid: conditions[index].uid,
				});
			}
		}
	}
	const space = container.querySelector('[data-operation-id="item"]');
	expect(space?.querySelectorAll('[data-ui="StudioProductionLineInput"]')).toHaveLength(1);
});
