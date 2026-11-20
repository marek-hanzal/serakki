// @vitest-environment jsdom
import { chainItems } from "./ItemChainResult.test/fixture";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { GraphNode } from "~studio/graph/type/GraphNode";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { ItemChainResult } from "~studio/item-chain/ui/ItemChainResult";

it("retains parallel outcomes, alternatives and return cycles under their source and exact operation", () => {
	const line = ProductionLineSchema.parse({
		outcome: {
			type: "sequence",
			outcome: [],
		},
		runtimeMs: 0,
		uid: 601,
		title: "Recipe",
		input: [],
	});
	const outcome = OutcomeSchema.parse({
		subject: "item" as const,
		type: "item",
		itemUid: 102,
		quantity: {
			min: 1,
			max: 2,
		},
		placement: "drop",
	});
	const first: GraphEdge = {
		id: "first",
		from: "item:101",
		to: "item:102",
		kind: "line-item-outcome",
		operationId: "line",
		source: [
			"items",
			101,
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
			alternative: true,
			rollIndex: 0,
			chance: 0,
			outcomeIndex: 0,
			outcome,
		},
	};
	const parallel: GraphEdge = {
		...first,
		id: "parallel",
		source: [
			...first.source.slice(0, -1),
			1,
		],
		annotations: {
			...first.annotations,
			outcomeIndex: 1,
		},
	};
	const alternative: GraphEdge = {
		...first,
		id: "alternative",
		source: [
			"items",
			101,
			"lines",
			0,
			"outcome",
			"sets",
			1,
			"roll",
			0,
			"outcome",
			0,
		],
		annotations: {
			...first.annotations,
			setIndex: 1,
			setWeight: 3,
			chance: 0.5,
		},
	};
	const returnEdge: GraphEdge = {
		id: "return",
		from: "item:102",
		to: "item:101",
		kind: "replace-outcome",
		operationId: "interaction",
		source: [
			"items",
			103,
			"interaction",
			0,
			"result",
		],
		annotations: {
			role: "target",
		},
	};
	const result: GraphResult = {
		projectId: "project",
		revision: 1,
		status: "yes",
		truncated: true,
		reasons: [
			"limit",
		],
		expansions: 4,
		nodes: [
			...chainItems.map(
				({ uid, title }) =>
					({
						id: `item:${uid}`,
						kind: "item",
						title,
						missing: false,
						source: [
							"items",
							uid,
						],
					}) satisfies GraphNode,
			),
		],
		// The backend's canonical order need not be traversal order.
		edges: [
			returnEdge,
			parallel,
			alternative,
			first,
		],
		paths: [
			{
				nodes: [
					"item:101",
					"item:102",
				],
				edges: [
					"first",
				],
			},
		],
		operations: [
			{
				id: "line",
				kind: "line",
				owner: "item:101",
				source: [
					"items",
					101,
					"lines",
					0,
				],
				data: {
					...line,
					runtimeMs: 1000,
					visible: 1101,
				},
			},
			{
				id: "interaction",
				kind: "interaction",
				owner: "item:103",
				source: [
					"items",
					103,
					"interaction",
					0,
				],
				data: {
					uid: 602,
					on: "apply",
					selector: {
						type: "item",
						itemUid: 102,
					},
				},
			},
		],
	};
	const container = document.createElement("div");
	container.innerHTML = renderToStaticMarkup(
		<ItemChainResult
			itemUid={101}
			result={result}
		/>,
	);
	const sources = [
		...container.querySelectorAll('[data-ui="StudioChainSource"]'),
	];
	expect(sources.map((source) => source.getAttribute("data-source-id"))).toEqual([
		"item:101",
		"item:102",
	]);
	expect(
		sources.map((source) =>
			source.closest('[data-ui="StudioChainStep"]')?.getAttribute("data-step"),
		),
	).toEqual([
		"1",
		"2",
	]);
	const occurrences = [
		...container.querySelectorAll('[data-ui="StudioChainRelationship"]'),
	];
	expect(occurrences.map((entry) => entry.getAttribute("data-edge-id")).sort()).toEqual([
		"alternative",
		"first",
		"parallel",
		"return",
	]);
	for (const edge of result.edges)
		expect(container.querySelectorAll(`[data-origin-edge="${edge.id}"]`)).toHaveLength(1);
	const sets = sources[0].querySelectorAll('[data-ui="StudioChainOutputSet"]');
	expect(sets).toHaveLength(2);
	expect(sets[0].querySelectorAll('[data-ui="StudioChainRelationship"]')).toHaveLength(2);
	expect(sets[0].textContent).toContain("0% chance");
	expect(sets[1].textContent).toContain("50% chance");
	expect(sources[1].textContent).toContain("Apply");
	expect(sources[1].querySelector('[data-operation-id="interaction"]')).not.toBeNull();
});
