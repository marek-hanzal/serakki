import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, expect, it, vi } from "vitest";

import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import type { EditorGraphSnapshot } from "~/graph/worker/createEditorGraphWorkerFx";
import { GraphWorkerError } from "~/graph/error/GraphWorkerError";

const state = vi.hoisted<{
	project: ProjectPayloadSchema.Type | undefined;
	worker: EditorGraphSnapshot | undefined;
}>(() => ({
	project: undefined,
	worker: undefined,
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		if (state.project === undefined) throw new Error("Missing test project.");
		return state.project;
	},
}));
vi.mock("~/graph/ui/EditorGraphProvider", () => ({
	useEditorGraphSession: () => session,
}));
import { useEditorGraphQuery } from "~/graph/ui/useEditorGraphQuery";
import { readItemConnectionQueryFn } from "~/graph/fn/readItemConnectionQueryFn";
import { projectFn } from "../fx/createProjectGraphFx.test/fixtures";

const session = {
	status: "ready",
	get worker() {
		if (state.worker === undefined) throw new Error("Missing test worker.");
		return state.worker;
	},
};
beforeEach(() => {
	state.project = {
		...projectFn([]),
		projectId: "project",
	};
});
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const Harness = ({ query }: { readonly query: GraphQuerySchema.Type }) => {
	const result = useEditorGraphQuery(query);
	return (
		<div
			data-status={result.status}
			data-error={result.status === "error" ? result.message : undefined}
			data-revision={result.status === "ready" ? result.result.revision : undefined}
		/>
	);
};

class FailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}

it("projects an isolated Graph Worker failure as a recoverable query error", async () => {
	state.worker = {
		queryFx: () =>
			Effect.fail(
				new GraphWorkerError({
					message: "Query rejected",
				}),
			),
	};
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	await act(async () => root.render(<Harness query={readItemConnectionQueryFn("A", "all")} />));
	expect(container.firstElementChild?.getAttribute("data-status")).toBe("error");
	expect(container.firstElementChild?.getAttribute("data-error")).toBe("Query rejected");
});

it.each([
	Cause.die(new Error("Query defect")),
	Cause.interrupt(),
	Cause.combine(
		Cause.fail(
			new GraphWorkerError({
				message: "Query rejected",
			}),
		),
		Cause.die(new Error("Query defect")),
	),
])("preserves a nonrecoverable query Cause at the mounted render boundary: %s", async (cause) => {
	state.worker = {
		queryFx: () => Effect.failCause(cause),
	};
	const caughtFn = vi.fn();
	const container = document.createElement("div");
	const root = createRoot(container, {
		onCaughtError: caughtFn,
	});
	roots.push(root);
	await act(async () =>
		root.render(
			<FailureBoundary>
				<Harness query={readItemConnectionQueryFn("A", "all")} />
			</FailureBoundary>,
		),
	);
	expect(caughtFn).toHaveBeenCalledOnce();
	expect(caughtFn.mock.calls[0][0]).toEqual(cause);
	expect(container.firstElementChild).toBeNull();
});

it("hides a settled old revision immediately, aborts obsolete queries, and rejects their late completions", async () => {
	const pending: Array<{
		readonly signal: AbortSignal;
		readonly resolveFn: (result: GraphResult) => void;
		readonly query: GraphQuerySchema.Type;
	}> = [];
	state.worker = {
		queryFx: (query) =>
			Effect.promise(
				(signal) =>
					new Promise((resolveFn) => {
						pending.push({
							signal,
							resolveFn,
							query,
						});
					}),
			),
	};
	const resultFn = (revision: number): GraphResult => ({
		projectId: "project",
		revision,
		status: "no",
		truncated: false,
		reasons: [],
		nodes: [],
		edges: [],
		operations: [],
		paths: [],
		expansions: 0,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const first = readItemConnectionQueryFn("A", "all");
	await act(async () => root.render(<Harness query={first} />));
	await act(async () => pending[0].resolveFn(resultFn(1)));
	expect(container.firstElementChild?.getAttribute("data-revision")).toBe("1");
	const currentProject = state.project;
	if (currentProject === undefined) throw new Error("Missing test project.");
	state.project = {
		...currentProject,
		revision: 2,
	};
	await act(async () => root.render(<Harness query={first} />));
	expect(container.firstElementChild?.getAttribute("data-status")).toBe("loading");
	const latest = readItemConnectionQueryFn("B", "accepts-merge");
	await act(async () => root.render(<Harness query={latest} />));
	expect(pending[1].signal.aborted).toBe(true);
	await act(async () => pending[1].resolveFn(resultFn(2)));
	expect(container.firstElementChild?.getAttribute("data-status")).toBe("loading");
	await act(async () => pending[2].resolveFn(resultFn(2)));
	expect(container.firstElementChild?.getAttribute("data-revision")).toBe("2");
	expect(pending[2].query).toEqual(latest);
	await act(async () => root.render(<Harness query={first} />));
	await act(async () => root.unmount());
	roots.splice(roots.indexOf(root), 1);
	expect(pending[3].signal.aborted).toBe(true);
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
