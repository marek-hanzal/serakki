import { timeConditions } from "~test/condition/support/timeConditions";
const chainItems = [
	{
		uid: 101,
		title: "A",
	},
	{
		uid: 102,
		title: "B",
	},
	{
		uid: 103,
		title: "C",
	},
] as const;
const conditions = timeConditions({
	daytime: 1101,
	daytimeRuleSet: 1102,
	nighttime: 1103,
	nighttimeRuleSet: 1104,
}).conditions;
// @vitest-environment jsdom
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { GraphEdge } from "~studio/graph/type/GraphEdge";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { GraphNode } from "~studio/graph/type/GraphNode";
import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

vi.mock("~studio/graph/ui/GraphNodeReference", async (importOriginal) => {
	const { GraphNodeReference } =
		await importOriginal<typeof import("~studio/graph/ui/GraphNodeReference")>();
	return {
		GraphNodeReference: ({ id, node }: { readonly id: string; readonly node?: GraphNode }) => (
			<span
				data-node-id={id}
				data-node-title={node?.title}
			>
				<GraphNodeReference
					id={id}
					node={node}
				/>
			</span>
		),
	};
});
vi.mock("~studio/studio-entry/ui/useStudioEntry", () => ({
	useStudioEntry: () => "/desktop/studio/$projectId",
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => <span />,
}));
vi.mock("~studio/ui/ui/ButtonLink", () => ({
	ButtonLink: ({
		to,
		params,
		search,
		children,
	}: {
		readonly to: string;
		readonly params?: Readonly<Record<string, string | number>>;
		readonly search?: Readonly<Record<string, unknown>>;
		readonly children: ReactNode;
	}) => (
		<a
			data-to={to}
			data-params={JSON.stringify(params)}
			data-search={JSON.stringify(search)}
		>
			{children}
		</a>
	),
}));
vi.mock("~studio/item-authoring/ui/SelectorDetail", () => ({
	SelectorDetail: ({
		selector,
	}: {
		selector: {
			itemUid?: number;
			groupUid?: number;
		};
	}) => <span>{selector.itemUid ?? selector.groupUid}</span>,
}));
vi.mock("~studio/graph/ui/GraphOriginLink", () => ({
	GraphOriginLink: ({ edge }: { readonly edge: GraphEdge }) => (
		<span data-origin-edge={edge.id} />
	),
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		projectId: "project",
		config: {
			spaces: [
				{
					uid: 201,
					title: "Room A",
				},
			],
			atmospheres: [],
			itemById: new Map(
				chainItems.map(({ uid, title }) => [
					uid,
					{
						conditions: uid === 101 ? conditions : [],
						uid,

						counters: [
							{
								uid: 701,
								title: "Fuel",
							},
						],
						title,
						artwork: {
							materialUid: 801,
							scale: 0.8,
						},
					},
				]),
			),
		},
	}),
}));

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
