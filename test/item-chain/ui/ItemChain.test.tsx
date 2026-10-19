// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { EditorSelect } from "~/editor-control/ui/EditorSelect";
import type { EditorGraphQueryState } from "~/graph/ui/useEditorGraphQuery";
import type { EditorGraphSnapshot } from "~/graph/worker/createEditorGraphWorkerFx";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { projectFn } from "../../graph/fx/createProjectGraphFx.test/fixtures";

const state = vi.hoisted<{
	project: ProjectPayloadSchema.Type | undefined;
	worker: EditorGraphSnapshot | undefined;
}>(() => ({
	project: undefined,
	worker: undefined,
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		if (state.project === undefined) throw new Error("Missing project.");
		return state.project;
	},
}));
vi.mock("~/graph/ui/EditorGraphProvider", () => ({
	useEditorGraphSession: () => session,
}));
vi.mock("~/editor-control/ui/EditorSelect", () => ({
	EditorSelect: ({ value, onChangeFn }: ComponentProps<typeof EditorSelect<string>>) => (
		<button
			type="button"
			onClick={() => onChangeFn(value === "5" ? "2" : "3")}
		>
			{value}
		</button>
	),
}));
vi.mock("~/graph/ui/GraphQueryResult", () => ({
	GraphQueryResult: ({ state }: { readonly state: EditorGraphQueryState }) => (
		<output data-status={state.status}>
			{state.status === "ready" ? state.result.nodes[0]?.id : ""}
		</output>
	),
}));
import { ItemChain } from "~/item-chain/ui/ItemChain";

const session = {
	status: "ready",
	get worker() {
		if (state.worker === undefined) throw new Error("Missing worker.");
		return state.worker;
	},
};
const translator = createTranslatorFn({
	translations: {},
});
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	RendererRuntime.runSync(Effect.void);
});
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
});
afterAll(() => RendererRuntime.dispose());

it("keeps chosen depth across Item changes and settles only the matching Item/depth query", async () => {
	state.project = projectFn(
		[],
		[
			"A",
			"B",
		],
	);
	const pending: Array<{
		readonly query: GraphQuerySchema.Type;
		readonly signal: AbortSignal;
		readonly resolveFn: (result: GraphResult) => void;
	}> = [];
	state.worker = {
		queryFx: (query) =>
			Effect.promise(
				(signal) =>
					new Promise((resolveFn) => {
						pending.push({
							query,
							signal,
							resolveFn,
						});
					}),
			),
	};
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	const renderFn = async (itemUid: string) =>
		act(async () =>
			root.render(
				<TranslationContext value={translator}>
					<ItemChain itemUid={itemUid} />
				</TranslationContext>,
			),
		);
	const chooseDepthFn = async () => act(async () => container.querySelector("button")?.click());
	const settleFn = async (index: number) =>
		act(async () =>
			pending[index].resolveFn({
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
						id: pending[index].query.from ?? "",
						kind: "item",
						title: "Item",
						missing: false,
						source: [],
					},
				],
			}),
		);
	await renderFn("A");
	expect(pending[0].query).toMatchObject({
		kind: "traverse",
		from: "item:A",
		direction: "out",
		maxDepth: 5,
		detail: "full",
	});
	expect(pending[0].query.kinds).toContain("merge-target-replacement");
	await chooseDepthFn();
	expect(pending[0].signal.aborted).toBe(true);
	expect(pending[1].query).toMatchObject({
		from: "item:A",
		maxDepth: 2,
	});
	await renderFn("B");
	expect(container.querySelector("button")?.textContent).toBe("2");
	expect(pending[1].signal.aborted).toBe(true);
	expect(pending[2].query).toMatchObject({
		from: "item:B",
		maxDepth: 2,
	});
	await settleFn(0);
	await settleFn(1);
	expect(container.querySelector("output")?.dataset.status).toBe("loading");
	expect(container.querySelector("output")?.textContent).toBe("");
	await settleFn(2);
	expect(container.querySelector("output")?.textContent).toBe("item:B");
	await renderFn("B");
	expect(pending).toHaveLength(3);
	expect(pending[2].signal.aborted).toBe(false);
	expect(container.querySelector("output")?.dataset.status).toBe("ready");
	await chooseDepthFn();
	expect(pending[3].query).toMatchObject({
		from: "item:B",
		maxDepth: 3,
	});
	expect(container.querySelector("output")?.dataset.status).toBe("loading");
	expect(container.querySelector("output")?.textContent).toBe("");
	await act(async () => root.unmount());
	roots.splice(roots.indexOf(root), 1);
	expect(pending[3].signal.aborted).toBe(true);
	await settleFn(3);
	expect(container.textContent).toBe("");
});
