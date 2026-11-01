import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphNode } from "~/graph/type/GraphNode";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

vi.mock("~/graph/ui/GraphNodeReference", () => ({
	GraphNodeReference: ({ id, node }: { readonly id: string; readonly node?: GraphNode }) => (
		<span
			data-node-id={id}
			data-node-title={node?.title}
		>
			{id}
		</span>
	),
}));
vi.mock("~/item-authoring/ui/SelectorDetail", () => ({
	SelectorDetail: ({
		selector,
	}: {
		selector: {
			itemUid?: string;
			group?: string;
		};
	}) => <span>{selector.itemUid ?? selector.group}</span>,
}));
vi.mock("~/graph/ui/GraphOriginLink", () => ({
	GraphOriginLink: ({ edge }: { readonly edge: GraphEdge }) => (
		<span data-origin-edge={edge.id} />
	),
}));
vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			itemById: new Map(
				[
					"A",
					"B",
					"C",
				].map((uid) => [
					uid,
					{
						uid,
						counters: [],
						title: uid,
						artwork: {
							materialUid: "art",
							scale: 0.8,
						},
					},
				]),
			),
		},
	}),
}));

import { ItemChainResult } from "~/item-chain/ui/ItemChainResult";

it("retains parallel outcomes, alternatives and return cycles under their source and exact operation", () => {
	const line = LineSchema.parse({
		...constantLineConditions,
		uid: "line",
		title: "Recipe",
		input: [],
	});
	const influenceId = readGraphLogicIdFn({
		kind: "influence",
		ownerItemUid: "A",
		uid: "warmth",
	});
	const outcome = OutcomeSchema.parse({
		subject: "item" as const,
		type: "item",
		itemUid: "B",
		quantity: {
			min: 1,
			max: 2,
		},
		placement: "drop",
		...constantOutcomeConditions,
	});
	const first: GraphEdge = {
		id: "first",
		from: "item:A",
		to: "item:B",
		kind: "line-item-outcome",
		operationId: "line",
		source: [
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
		],
		annotations: {
			setIndex: 0,
			setWeight: 1,
			alternative: true,
			rollIndex: 0,
			rollType: "chance",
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
			"A",
			"lines",
			0,
			"outcome",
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
		from: "item:B",
		to: "item:A",
		kind: "replace-outcome",
		operationId: "merge",
		source: [
			"items",
			"C",
			"merge",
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
			...[
				"A",
				"B",
				"C",
			].map(
				(uid) =>
					({
						id: `item:${uid}`,
						kind: "item",
						title: uid,
						missing: false,
						source: [
							"items",
							uid,
						],
					}) satisfies GraphNode,
			),
			{
				id: influenceId,
				kind: "influence",
				title: "Warmth",
				ownerItemUid: "A",
				localUid: "warmth",
				missing: false,
				source: [
					"items",
					"A",
					"influences",
					0,
				],
			},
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
					"item:A",
					"item:B",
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
				owner: "item:A",
				source: [
					"items",
					"A",
					"lines",
					0,
				],
				data: line,
				execution: {
					...line,
					uid: "production:recipe",
					sourceUid: "production:recipe",
					lineUid: line.uid,
					type: "production",
					trigger: "manual",
					runtimeMs: 1000,
					default: false,
					ui: "default",
					show: constantLineConditions.enable,
					hide: constantLineConditions.disable,
					influences: [
						"warmth",
					],
				},
			},
			{
				id: "merge",
				kind: "merge",
				owner: "item:C",
				source: [
					"items",
					"C",
					"merge",
					0,
				],
				data: {
					uid: "merge",
					on: "dragged",
					first: "target",
					target: {
						type: "item",
						itemUid: "B",
					},
				},
			},
		],
	};
	const container = document.createElement("div");
	container.innerHTML = renderToStaticMarkup(
		<ItemChainResult
			itemUid="A"
			result={result}
		/>,
	);
	const sources = [
		...container.querySelectorAll('[data-ui="StudioChainSource"]'),
	];
	expect(sources.map((source) => source.getAttribute("data-source-id"))).toEqual([
		"item:A",
		"item:B",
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
	expect(sources[1].textContent).toContain("Merge · When dragged");
	expect(sources[1].textContent).toContain("Target first");
	expect(sources[1].querySelector('[data-operation-id="merge"]')).not.toBeNull();
	expect(
		[
			...container.querySelectorAll("[data-node-id]"),
		]
			.find((node) => node.getAttribute("data-node-id") === influenceId)
			?.getAttribute("data-node-title"),
	).toBe("Warmth");
});
