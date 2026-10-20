import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
// @vitest-environment jsdom
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { EditorProjectReplacementBoundary } from "~/authoring-session/ui/EditorProjectReplacementBoundary";
import { Cause, Effect } from "effect";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { EditorGraphWorker } from "~/graph/type/EditorGraphWorker";
import type { EditorGraphSnapshot } from "~/graph/type/EditorGraphSnapshot";
import { GraphWorkerError } from "~/graph/error/GraphWorkerError";

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project,
}));

const state = vi.hoisted(() => {
	const acquisition: {
		failure?: Cause.Cause<GraphWorkerError>;
	} = {};
	return {
		project: {
			projectId: "project",
			revision: 1,
		},
		publishFn: vi.fn<EditorGraphWorker["publishFx"]>(),
		spawnFn: vi.fn(),
		releaseFn: vi.fn(),
		acquisition,
	};
});
vi.mock("~/graph/worker/createEditorGraphWorkerFx", () => ({
	createEditorGraphWorkerFx: () =>
		state.acquisition.failure === undefined
			? Effect.acquireRelease(
					Effect.sync(() => {
						state.spawnFn();
						return {
							publishFx: (project) => state.publishFn(project),
						} satisfies EditorGraphWorker;
					}),
					() =>
						Effect.sync(() => {
							state.releaseFn();
						}),
				)
			: Effect.failCause(state.acquisition.failure),
}));
import { readItemConnectionQueryFn } from "~/graph/fn/readItemConnectionQueryFn";
import type { GraphResult } from "~/graph/type/GraphResult";
import { EditorGraphProvider } from "~/graph/ui/EditorGraphProvider";
import { useEditorGraphSession } from "~/graph/ui/useEditorGraphSession";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const observed: EditorGraphSnapshot[] = [];
const query = readItemConnectionQueryFn("A", "all");
const result: GraphResult = {
	projectId: "project",
	revision: 1,
	status: "no",
	truncated: false,
	reasons: [],
	nodes: [],
	edges: [],
	operations: [],
	paths: [],
	expansions: 0,
};
const currentFn = () => {
	const current = observed.at(-1);
	if (current === undefined) throw new Error("Missing mounted reader.");
	return current;
};
beforeEach(() => {
	state.spawnFn.mockClear();
	state.releaseFn.mockClear();
	state.acquisition.failure = undefined;
	state.publishFn.mockReset().mockImplementation(() =>
		Effect.succeed({
			queryFx: () => Effect.succeed(result),
		}),
	);
	observed.splice(0);
});
const Surface = () => {
	const session = useEditorGraphSession();
	if (session.status === "ready") observed.push(session.worker);
	return (
		<span
			data-status={session.status}
			data-error={session.status === "error" ? session.message : undefined}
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

it("projects an isolated worker acquisition failure as a recoverable session error", async () => {
	state.acquisition.failure = Cause.fail(
		new GraphWorkerError({
			message: "Worker rejected",
		}),
	);
	const container = document.createElement("div");
	const root = createRoot(container);
	try {
		await act(async () =>
			root.render(
				<EditorGraphProvider>
					<Surface />
				</EditorGraphProvider>,
			),
		);
		expect(container.firstElementChild?.getAttribute("data-error")).toBe("Worker rejected");
	} finally {
		await act(async () => root.unmount());
	}
});

it.each([
	Cause.die(new Error("Worker defect")),
	Cause.interrupt(),
	Cause.combine(
		Cause.fail(
			new GraphWorkerError({
				message: "Worker rejected",
			}),
		),
		Cause.die(new Error("Worker defect")),
	),
])(
	"preserves a nonrecoverable worker acquisition Cause at the mounted render boundary: %s",
	async (cause) => {
		state.acquisition.failure = cause;
		const caughtFn = vi.fn();
		const container = document.createElement("div");
		const root = createRoot(container, {
			onCaughtError: caughtFn,
		});
		try {
			await act(async () =>
				root.render(
					<FailureBoundary>
						<EditorGraphProvider>
							<Surface />
						</EditorGraphProvider>
					</FailureBoundary>,
				),
			);
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0][0]).toEqual(cause);
			expect(container.firstElementChild).toBeNull();
		} finally {
			await act(async () => root.unmount());
		}
	},
);

it("shares one scoped worker across mounted graph views and releases it when the project closes", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await act(async () =>
			root.render(
				<EditorGraphProvider>
					<Surface />
					<Surface />
				</EditorGraphProvider>,
			),
		);
		expect(state.spawnFn).toHaveBeenCalledTimes(1);
		expect(new Set(observed).size).toBe(1);
		expect(state.publishFn).not.toHaveBeenCalled();
		await Effect.runPromise(currentFn().queryFx(query));
		expect(state.publishFn).toHaveBeenCalledTimes(1);
		await act(async () =>
			root.render(
				<EditorGraphProvider>
					<Surface key="replacement-view" />
				</EditorGraphProvider>,
			),
		);
		expect(state.spawnFn).toHaveBeenCalledTimes(1);
		expect(new Set(observed).size).toBe(1);
		expect(state.publishFn).toHaveBeenCalledTimes(1);
		expect(state.releaseFn).not.toHaveBeenCalled();
		const before = observed.at(-1);
		state.project = {
			...state.project,
		};
		await act(async () =>
			root.render(
				<EditorGraphProvider>
					<Surface />
					<Surface />
				</EditorGraphProvider>,
			),
		);
		expect(state.spawnFn).toHaveBeenCalledTimes(1);
		expect(observed.at(-1)).not.toBe(before);
		expect(state.publishFn).toHaveBeenCalledTimes(1);
		await Effect.runPromise(currentFn().queryFx(query));
		expect(state.publishFn).toHaveBeenCalledTimes(2);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
	expect(state.releaseFn).toHaveBeenCalledTimes(1);
});

it("recreates the worker for a replacement epoch even when project identity and revision stay equal", async () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	state.spawnFn.mockClear();
	state.releaseFn.mockClear();
	observed.splice(0);
	const view = (
		<RegistryContext.Provider value={registry}>
			<EditorProjectReplacementBoundary>
				<EditorGraphProvider>
					<Surface />
				</EditorGraphProvider>
			</EditorProjectReplacementBoundary>
		</RegistryContext.Provider>
	);
	try {
		await act(async () => root.render(view));
		expect(state.spawnFn).toHaveBeenCalledTimes(1);
		const originalWorker = observed.at(-1);
		await act(async () => registry.set(EditorProjectReplacementEpochAtom("project"), 1));
		expect(state.releaseFn).toHaveBeenCalledTimes(1);
		expect(state.spawnFn).toHaveBeenCalledTimes(2);
		expect(observed.at(-1)).not.toBe(originalWorker);
	} finally {
		await act(async () => root.unmount());
		container.remove();
		registry.dispose();
	}
	expect(state.releaseFn).toHaveBeenCalledTimes(2);
});

it("shares lazy admission across cancelled views and cancels it only on Project replacement or close", async () => {
	const pending: Array<{
		signal: AbortSignal;
		resolveFn: (reader: EditorGraphSnapshot) => void;
	}> = [];
	state.publishFn.mockImplementation(() =>
		Effect.promise(
			(signal) =>
				new Promise((resolveFn) =>
					pending.push({
						signal,
						resolveFn,
					}),
				),
		),
	);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const view = () => (
		<EditorGraphProvider>
			<Surface />
		</EditorGraphProvider>
	);
	const obsoleteResult = {
		...result,
		revision: 99,
	};
	try {
		await act(async () => root.render(view()));
		expect(pending).toHaveLength(0);
		const controller = new AbortController();
		const oldReader = currentFn();
		let abandonedState = "pending";
		const abandoned = Effect.runPromise(oldReader.queryFx(query), {
			signal: controller.signal,
		}).catch(() => {
			abandonedState = "cancelled";
			return abandonedState;
		});
		const sibling = Effect.runPromise(oldReader.queryFx(query)).catch(() => "replaced");
		await vi.waitFor(() => expect(pending).toHaveLength(1));
		controller.abort();
		await vi.waitFor(() => expect(abandonedState).toBe("cancelled"));
		await expect(abandoned).resolves.toBe("cancelled");
		expect(pending[0].signal.aborted).toBe(false);
		state.project = {
			...state.project,
		};
		await act(async () => root.render(view()));
		expect(pending[0].signal.aborted).toBe(true);
		await expect(sibling).resolves.toBe("replaced");
		expect(pending).toHaveLength(1);
		const latest = Effect.runPromise(currentFn().queryFx(query));
		await vi.waitFor(() => expect(pending).toHaveLength(2));
		await act(async () =>
			pending[1].resolveFn({
				queryFx: () => Effect.succeed(result),
			}),
		);
		await expect(latest).resolves.toEqual(result);
		await act(async () =>
			pending[0].resolveFn({
				queryFx: () => Effect.succeed(obsoleteResult),
			}),
		);
		await expect(Effect.runPromise(currentFn().queryFx(query))).resolves.toEqual(result);
		expect(pending).toHaveLength(2);
		state.project = {
			...state.project,
		};
		await act(async () => root.render(view()));
		const closing = Effect.runPromise(currentFn().queryFx(query)).catch(() => "closed");
		await vi.waitFor(() => expect(pending).toHaveLength(3));
		await act(async () => root.unmount());
		expect(pending[2].signal.aborted).toBe(true);
		await expect(closing).resolves.toBe("closed");
	} finally {
		for (const request of pending)
			request.resolveFn({
				queryFx: () => Effect.succeed(result),
			});
		await act(async () => root.unmount());
		container.remove();
	}
	expect(state.releaseFn).toHaveBeenCalledTimes(1);
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
