// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";

const state = vi.hoisted<{
	result: GraphResult | undefined;
	queries: GraphQuerySchema.Type[];
	countResult: GraphResult | undefined;
	countStatus: "ready" | "loading" | "error";
	searchPlaceholder: string;
	filterOptions: {
		value: string;
		trailingLabel?: string;
	}[];
}>(() => {
	let result: GraphResult | undefined;
	const queries: GraphQuerySchema.Type[] = [];
	let countResult: GraphResult | undefined;
	const countStatus = "ready";
	const filterOptions: {
		value: string;
		trailingLabel?: string;
	}[] = [];
	return {
		result,
		queries,
		countResult,
		countStatus,
		searchPlaceholder: "",
		filterOptions,
	};
});

const resultFn = (): GraphResult => {
	if (state.result === undefined) throw new Error("Expected graph query result.");
	return state.result;
};

vi.mock("~/graph/ui/useEditorGraphQuery", () => ({
	useEditorGraphQuery: (query: GraphQuerySchema.Type) => {
		state.queries.push(query);
		if (query.detail === "summary" && state.countStatus !== "ready")
			return {
				status: state.countStatus,
			};
		return {
			status: "ready",
			result: query.detail === "summary" ? (state.countResult ?? resultFn()) : resultFn(),
		};
	},
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => project,
}));
vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (label: string) => label,
	}),
}));
vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => createElement("span"),
}));
vi.mock("~/item-authoring/ui/RulesDetail", () => ({
	RulesDetail: () => null,
}));
vi.mock("~/item-authoring/ui/QueryDetail", () => ({
	QueryDetail: () => null,
}));
vi.mock("~/editor-control/ui/EditorSearchCombobox", () => ({
	EditorSearchCombobox: ({
		onChangeFn,
		placeholder,
	}: {
		readonly onChangeFn: (id: string) => void;
		readonly placeholder: string;
	}) => {
		state.searchPlaceholder = placeholder;
		return createElement("button", {
			"data-ui": "Counterpart",
			onClick: () => onChangeFn("item:A"),
		});
	},
}));
vi.mock("~/editor-control/ui/EditorSelect", () => ({
	EditorSelect: ({
		onChangeFn,
		label,
		options,
	}: {
		readonly onChangeFn: (value: string) => void;
		readonly label: string;
		readonly options: {
			value: string;
			trailingLabel?: string;
		}[];
	}) => {
		state.filterOptions = options;
		return createElement("button", {
			"data-ui": "Filter",
			onClick: () => onChangeFn(label === "Depth" ? "2" : "merges-into"),
		});
	},
}));
vi.mock("~/ui/ui/ButtonLink", () => ({
	ButtonLink: ({
		children,
		params,
		search,
		to,
		...props
	}: Record<string, unknown> & {
		children?: ReactNode;
	}) =>
		createElement(
			"a",
			{
				...props,
				"data-params": JSON.stringify(params),
				"data-search": JSON.stringify(search),
				"data-to": to,
			},
			children,
		),
}));
vi.mock("~/ui/ui/LinkButtonLink", async () => ({
	LinkButtonLink: (await import("~/ui/ui/ButtonLink")).ButtonLink,
}));

import { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { GraphEdgeRow } from "~/graph/ui/GraphEdgeRow";

import { GraphNodeReference } from "~/graph/ui/GraphNodeReference";

import { LineSchema } from "~/production-line/schema/LineSchema";

const project = {
	projectId: "project",
	config: prepareGameConfigFn({
		...editorTestConfig,
		...{
			start: {
				currentSpace: 0,
				spaces: [
					{
						space: 3,
						templateUid: "layout",
					},
				],
			},
			templates: [
				{
					uid: "layout",
					title: "Layout",
					width: 4,
					height: 4,
					board: [],
				},
			],
			items: Object.fromEntries(
				[
					"A",
					"B",
					"C",
				].map((uid) => [
					uid,
					ItemSchema.parse({
						uid,
						title: uid,
						artwork: {
							default: [
								"art",
							],
							scale: 1,
						},
					}),
				]),
			),
		},
	}),
};
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	state.queries = [];
	state.countResult = undefined;
	state.countStatus = "ready";
});
const mountFn = async (content: ReactNode) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () => root.render(content));
	return container;
};
const emptyResultFn = (): GraphResult => ({
	projectId: "project",
	revision: 1,
	status: "yes",
	truncated: false,
	reasons: [],
	expansions: 1,
	paths: [],
	operations: [],
	nodes: [
		{
			id: "item:A",
			kind: "item",
			title: "A",
			missing: false,
			source: [
				"items",
				"A",
			],
		},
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
	],
	edges: [],
});

it.each([
	[
		"manual",
		undefined,
		"production",
	],
	[
		"clock-interval",
		undefined,
		"interval",
	],
	[
		"item-termination",
		"expired",
		"lifetime",
	],
	[
		"item-termination",
		"depleted",
		"units",
	],
] as const)(
	"routes %s line occurrences with %s cause to %s without losing their coordinates",
	async (trigger, terminationCause, sectionId) => {
		const line = LineSchema.parse({
			uid: "specific-line",
			trigger,
			...(terminationCause === undefined
				? {}
				: {
						terminationCause,
					}),
			title: "Specific line",
			description: "Specific",
			runtimeMs: 1000,
			input: [],
			rules: [],
		});
		const edge = {
			id: "occurrence",
			from: "item:A",
			to: "item:B",
			kind: "line-item-outcome",
			operationId: "line",
			source: [
				"items",
				"A",
				"lines",
				1,
				"outcome",
				2,
				"roll",
				3,
				"outcome",
				4,
				"itemUid",
			],
			annotations: {
				inputIndex: 1,
				setIndex: 2,
				rollIndex: 3,
				outcomeIndex: 4,
				ruleIndex: 5,
				whenIndex: 6,
			},
		} as const;
		const container = await mountFn(
			<GraphEdgeRow
				edge={edge}
				nodes={emptyResultFn().nodes}
				operation={{
					id: "line",
					owner: "item:A",
					source: [
						"items",
						"A",
						"lines",
						1,
					],
					kind: "line",
					data: line,
				}}
			/>,
		);
		const link = container.querySelector<HTMLAnchorElement>(
			'[data-ui="EditorGraphOriginLink"]',
		);
		expect(JSON.parse(link?.dataset.params ?? "null")).toEqual({
			projectId: "project",
			itemUid: "A",
			sectionId,
		});
		expect(JSON.parse(link?.dataset.search ?? "null")).toEqual({
			lineUid: "specific-line",
			input: 1,
			outcomeSet: 2,
			outcomeRoll: 3,
			outcomeIndex: 4,
			rule: 5,
			when: 6,
		});
		expect(link?.parentElement?.closest("a")).toBeNull();
	},
);

it.each([
	"constructor",
])(
	"renders absent prototype-named item %s without navigating inherited properties",
	async (uid) => {
		const container = await mountFn(
			<GraphNodeReference
				id={`item:${uid}`}
				node={{
					id: `item:${uid}`,
					kind: "item",
					title: uid,
					missing: true,
					source: [],
				}}
			/>,
		);
		expect(container.querySelector("a")).toBeNull();
		expect(container.textContent).toContain(uid);
	},
);

it("navigates a real own prototype-named item normally", async () => {
	const previous = project.config;
	const item = ItemSchema.parse({
		uid: "constructor",
		title: "Real item",
		artwork: {
			default: [
				"art",
			],
			scale: 1,
		},
	});
	project.config = {
		...previous,
		itemById: new Map(previous.itemById).set("constructor", item),
	};
	try {
		const container = await mountFn(<GraphNodeReference id="item:constructor" />);
		expect(
			JSON.parse(container.querySelector<HTMLAnchorElement>("a")?.dataset.params ?? "null")
				.itemUid,
		).toBe("constructor");
	} finally {
		project.config = previous;
	}
});

it("links template occurrences to their Board and configured spaces to the requested starting Board", async () => {
	const container = await mountFn(
		<>
			<GraphEdgeRow
				edge={{
					id: "placement",
					from: "template:layout",
					to: "item:B",
					kind: "template-item",
					source: [
						"templates",
						0,
						"board",
						0,
						"itemUid",
					],
					annotations: {
						position: {
							x: 2,
							y: 3,
						},
					},
				}}
				nodes={[]}
			/>
			<GraphNodeReference id="space:3" />
		</>,
	);
	const origins = container.querySelectorAll<HTMLAnchorElement>(
		'[data-ui="EditorGraphOriginLink"]',
	);
	expect(origins[0].dataset.to).toBe("./templates/$templateUid/detail/$sectionId");
	expect(JSON.parse(origins[0].dataset.params ?? "null")).toEqual({
		projectId: "project",
		templateUid: "layout",
		sectionId: "board",
	});
	const spaceLink = container.querySelector<HTMLAnchorElement>(
		'a[data-to="./project/detail/$sectionId"]',
	);
	expect(JSON.parse(spaceLink?.dataset.search ?? "null")).toEqual({
		space: 3,
	});
});
