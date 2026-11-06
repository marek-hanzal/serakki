import { readGraphInfluenceIdFn } from "~/graph/fn/readGraphInfluenceIdFn";
import { timeConditions } from "~test/condition/support/timeConditions";
// @vitest-environment jsdom
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { GraphEdge } from "~/graph/type/GraphEdge";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphOperation } from "~/graph/type/GraphOperation";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

vi.mock("~/graph/ui/GraphNodeReference", async (importOriginal) => {
	const { GraphNodeReference } =
		await importOriginal<typeof import("~/graph/ui/GraphNodeReference")>();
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
vi.mock("~/studio-entry/ui/useStudioEntry", () => ({
	useStudioEntry: () => "/my/studio/$projectId",
}));
vi.mock("~/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => <span />,
}));
vi.mock("~/ui/ui/ButtonLink", () => ({
	ButtonLink: ({
		to,
		params,
		search,
		children,
	}: {
		readonly to: string;
		readonly params?: Readonly<Record<string, string>>;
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
		projectId: "project",
		config: {
			spaces: [
				{
					uid: "A",
					title: "Room A",
				},
			],
			atmospheres: [],
			itemById: new Map(
				[
					"A",
					"B",
					"C",
				].map((uid) => [
					uid,
					{
						...timeConditions,
						uid,

						counters: [
							{
								uid: "fuel",
								title: "Fuel",
							},
						],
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
		uid: "line",
		title: "Recipe",
		input: [],
	});
	const influenceId = readGraphInfluenceIdFn({
		consumer: {
			type: "production",
			uid: "production:recipe",
		},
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
			"A",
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
		from: "item:B",
		to: "item:A",
		kind: "replace-outcome",
		operationId: "interaction",
		source: [
			"items",
			"C",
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
				influenceConsumer: {
					type: "production",
					uid: "production:recipe",
				},
				missing: false,
				source: [
					"items",
					"A",
					"production",
					"lines",
					0,
					"runtimeMs",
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
				executionSource: [
					"items",
					"A",
					"production",
					"lines",
					0,
				],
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
					visible: "condition:daytime",
					influences: [
						{
							uid: "warmth",
							title: "Warmth",
							conditionUid: "condition:daytime",
							modifier: {
								type: "multiplier",
								multiplier: 0.5,
							},
						},
					],
				},
			},
			{
				id: "interaction",
				kind: "interaction",
				owner: "item:C",
				source: [
					"items",
					"C",
					"interaction",
					0,
				],
				data: {
					uid: "interaction",
					on: "apply",
					selector: {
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
	expect(sources[1].textContent).toContain("Apply");
	expect(sources[1].querySelector('[data-operation-id="interaction"]')).not.toBeNull();
	expect(
		[
			...container.querySelectorAll("[data-node-id]"),
		]
			.find((node) => node.getAttribute("data-node-id") === influenceId)
			?.getAttribute("data-node-title"),
	).toBe("Warmth");
});

it("keeps use, set and Order conditions in their exact Item or Space namespace and shows world inputs", () => {
	const owners = [
		{
			kind: "item",
			id: "item:A",
			logic: {
				ownerItemUid: "A",
			},
			source: [
				"items",
				"A",
			],
			to: "./items/$itemUid/detail/$sectionId",
			params: {
				itemUid: "A",
			},
		},
		{
			kind: "space",
			id: "space:A",
			logic: {
				ownerSpaceUid: "A",
			},
			source: [
				"spaces",
				0,
			],
			to: "./spaces/$spaceUid/form/$sectionId",
			params: {
				spaceUid: "A",
			},
		},
	] as const;
	const query = {
		selector: {
			type: "item",
			itemUid: "B",
		},
		distance: "any",
	} as const;
	const outcome = OutcomeSchema.parse({
		available: "condition:daytime",
		type: "order",
		productionUid: "production:recipe",
		target: {
			type: "query",
			itemUid: query.selector.itemUid,
			distance: query.distance,
		},
	});
	const line = LineSchema.parse({
		uid: "line",
		title: "World recipe",
		input: [
			{
				type: "materials",
				query,
				mode: "consume",
				quantity: 1,
			},
			{
				type: "counter",
				target: {
					type: "query",
					itemUid: query.selector.itemUid,
					distance: query.distance,
				},
				counterUid: "fuel",
				cost: 3,
			},
		],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					available: "condition:daytime",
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
				id: "item:B",
				kind: "item",
				title: "B",
				missing: false,
				source: [
					"items",
					"B",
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
				...timeConditions.conditions.map((condition, index) => ({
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
					to: "item:B",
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
			(owner) =>
				({
					id: owner.kind,
					kind: "line",
					execution:
						owner.kind === "space"
							? {
									ownerKind: "space",
									uid: "space-interval-use",
									lineUid: line.uid,
									sourceUid: line.uid,
									type: "interval",
									trigger: "clock-interval",
									weight: 1,
									available: "condition:daytime",
								}
							: {
									...line,
									uid: "item-production-use",
									lineUid: line.uid,
									sourceUid: "item-production",
									type: "production",
									trigger: "manual",
									runtimeMs: 1000,
									default: false,
									ui: "default",
									available: "condition:daytime",
								},
					owner: owner.id,
					executionSource: [
						...owner.source,
						owner.kind === "space" ? "interval" : "production",
						"lines",
						0,
					],
					source: [
						...owner.source,
						"lines",
						0,
					],
					data: {
						...line,
						uid: `${owner.kind}-line`,
					},
				}) satisfies GraphOperation,
		),
	};
	const container = document.createElement("div");
	container.innerHTML = renderToStaticMarkup(
		<ItemChainResult
			itemUid="A"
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
		const expectedIds = timeConditions.conditions.slice(0, 1).map(({ uid }) =>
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
				expect(link?.textContent).toBe(timeConditions.conditions[index].title);
				expect(link?.getAttribute("data-to")).toBe(owner.to);
				expect(JSON.parse(link?.getAttribute("data-params") ?? "null")).toEqual({
					projectId: "project",
					...owner.params,
					sectionId: "conditions",
				});
				expect(JSON.parse(link?.getAttribute("data-search") ?? "null")).toEqual({
					conditionUid: timeConditions.conditions[index].uid,
				});
			}
		}
	}
	const space = container.querySelector('[data-operation-id="space"]');
	expect(space?.querySelectorAll('[data-ui="StudioProductionLineInput"]')).toHaveLength(1);
	const counter = space?.querySelector('[data-ui="StudioProductionLineCounterInput"]');
	expect(counter?.textContent).toContain("Fuel");
	expect(counter?.textContent).toContain("B");
	expect(counter?.textContent).toContain("−3");
});
