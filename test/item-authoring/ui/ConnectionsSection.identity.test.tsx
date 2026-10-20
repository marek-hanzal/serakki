// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import type { EditorGraphQueryState } from "~/graph/type/EditorGraphQueryState";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import { projectFn } from "../../graph/fx/createProjectGraphFx.test/fixtures";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";

const state = vi.hoisted<{
	project: ProjectPayloadSchema.Type | undefined;
	picker: ComponentProps<typeof EditorSearchCombobox> | undefined;
	queries: GraphQuerySchema.Type[];
	graph: EditorGraphQueryState;
}>(() => ({
	project: undefined,
	picker: undefined,
	queries: [],
	graph: {
		status: "loading",
	},
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		if (state.project === undefined) throw new Error("Missing project.");
		return state.project;
	},
}));
vi.mock("~/graph/ui/useEditorGraphQuery", () => ({
	useEditorGraphQuery: (query: GraphQuerySchema.Type) => {
		state.queries.push(query);
		return state.graph;
	},
}));
vi.mock("~/editor-control/ui/EditorSearchCombobox", () => ({
	EditorSearchCombobox: (props: ComponentProps<typeof EditorSearchCombobox>) => {
		state.picker = props;
		return null;
	},
}));
vi.mock("~/editor-control/ui/EditorSelect", () => ({
	EditorSelect: () => null,
}));
vi.mock("~/graph/ui/GraphQueryResult", () => ({
	GraphQueryResult: () => null,
}));
import { ConnectionsSection } from "~/item-authoring/ui/ConnectionsSection";

const translator = createTranslatorFn({
	translations: {},
});
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	state.queries = [];
	state.picker = undefined;
	state.graph = {
		status: "loading",
	};
});
const pickerFn = () => {
	if (state.picker === undefined) throw new Error("Missing picker.");
	return state.picker;
};
const mountFn = () => {
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	return async (itemUid: string, filter: "all" | "produces" = "all") => {
		await act(async () =>
			root.render(
				<TranslationContext value={translator}>
					<ConnectionsSection
						itemUid={itemUid}
						filter={filter}
						onFilterChangeFn={() => undefined}
					/>
				</TranslationContext>,
			),
		);
	};
};

it("keeps counterpart intent separate from typed search and scoped to the current Item", async () => {
	state.project = projectFn(
		[],
		[
			"A",
			"B",
			"C",
		],
	);
	const renderFn = mountFn();
	await renderFn("B");
	await act(async () => pickerFn().onChangeFn("item:A"));
	const oldPicker = pickerFn();
	await act(async () => pickerFn().onInputChangeFn?.("another search"));
	expect(pickerFn().value).toBe("item:A");
	await renderFn("B", "produces");
	expect(pickerFn().value).toBe("item:A");
	expect(state.queries.at(-1)).toMatchObject({
		from: "item:B",
		to: "item:A",
	});
	await renderFn("C");
	expect(pickerFn().value).toBe("");
	expect(
		state.queries.slice(-2).every((query) => query.from === "item:C" && query.to === undefined),
	).toBe(true);
	await act(async () => oldPicker.onChangeFn("item:B"));
	expect(pickerFn().value).toBe("");
	await act(async () => pickerFn().onChangeFn("item:B"));
	expect(pickerFn().value).toBe("item:B");
	await act(async () => pickerFn().onInputChangeFn?.(""));
	expect(pickerFn().value).toBe("");
	expect(state.queries.slice(-2).every((query) => query.to === undefined)).toBe(true);
});

it("projects current authored titles ahead of graph nodes and drops graph-only candidates while the query is obsolete", async () => {
	state.project = projectFn(
		[],
		[
			"A",
			"B",
		],
	);
	state.graph = {
		status: "ready",
		result: {
			projectId: "graph",
			revision: 1,
			status: "no",
			truncated: false,
			reasons: [],
			expansions: 0,
			paths: [],
			edges: [],
			operations: [],
			nodes: [
				{
					id: "item:A",
					kind: "item",
					title: "Stale graph title",
					missing: false,
					source: [],
				},
				{
					id: "item:missing",
					kind: "item",
					title: "Missing reference",
					missing: true,
					source: [],
				},
			],
		},
	};
	const renderFn = mountFn();
	await renderFn("B");
	await act(async () => pickerFn().onChangeFn("item:A"));
	const current = state.project.config.itemById.get("A");
	if (current === undefined) throw new Error("Missing A.");
	state.project = {
		...state.project,
		config: {
			...state.project.config,
			itemById: new Map(state.project.config.itemById).set("A", {
				...current,
				title: "Renamed A",
			}),
			templates: [
				{
					uid: "A",
					title: "Layout",
					width: 4,
					height: 4,
					board: [],
				},
			],
		},
	};
	await renderFn("B");
	expect(pickerFn().value).toBe("item:A");
	expect(pickerFn().options.filter(({ id }) => id === "item:A")).toMatchObject([
		{
			label: "Renamed A",
		},
	]);
	expect(pickerFn().options.find(({ id }) => id === "template:A")?.label).toBe(
		"Template · Layout",
	);
	expect(pickerFn().options.some(({ id }) => id === "item:missing")).toBe(true);
	state.graph = {
		status: "loading",
	};
	await renderFn("C");
	expect(pickerFn().options.some(({ id }) => id === "item:missing")).toBe(false);
	expect(pickerFn().options.find(({ id }) => id === "item:A")?.label).toBe("Renamed A");
});
