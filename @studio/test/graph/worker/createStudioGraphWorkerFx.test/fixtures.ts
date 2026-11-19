import { Effect, Exit, Scope } from "effect";
import { expect, vi } from "vitest";
import { createStudioGraphWorkerFx } from "~studio/graph/fx/createStudioGraphWorkerFx";
import type { GraphResult } from "~studio/graph/type/GraphResult";
import type { GraphWorkerResponse } from "~studio/graph/type/GraphWorkerResponse";
import type { GraphWorkerRequest } from "~studio/graph/type/GraphWorkerRequest";
import { projectFn } from "../../fx/createProjectGraphFx.test/fixtures";

vi.mock("~studio/graph/worker/projectGraph.worker.ts?worker&url", () => ({
	default: "https://cdn.example/graph.worker.js",
}));
export const project = {
	...projectFn([]),
	projectId: "project",
	revision: 3,
};
export const resultFn = (revision = 3): GraphResult => ({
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
export const harnessFn = async () => {
	const sent: GraphWorkerRequest[] = [];
	const postMessageFn = vi.fn((message: GraphWorkerRequest) => {
		sent.push(message);
	});
	const terminateFn = vi.fn();
	const workers: TestWorker[] = [];
	class TestWorker extends EventTarget implements Worker {
		onerror = null;
		onmessage = null;
		onmessageerror = null;
		constructor() {
			super();
			workers.push(this);
		}
		postMessage(message: GraphWorkerRequest) {
			postMessageFn(message);
		}
		terminate() {
			terminateFn();
		}
	}
	const scope = Scope.makeUnsafe();
	vi.stubGlobal("Worker", TestWorker);
	Effect.runSync(
		Scope.addFinalizer(
			scope,
			Effect.sync(() => vi.unstubAllGlobals()),
		),
	);
	const graph = await Effect.runPromise(
		createStudioGraphWorkerFx().pipe(
			Effect.provideService(Scope.Scope, scope),
			Effect.onError(() => Scope.close(scope, Exit.void)),
		),
	);
	return {
		graph,
		sent,
		postMessageFn,
		terminateFn,
		replyFn: (response: GraphWorkerResponse, index = workers.length - 1) =>
			workers[index]?.dispatchEvent(
				new MessageEvent("message", {
					data: response,
				}),
			),
		failFn: () => workers.at(-1)?.dispatchEvent(new Event("messageerror")),
		closeFn: () => Effect.runPromise(Scope.close(scope, Exit.void)),
	};
};

export const publishFn = async (harness: Awaited<ReturnType<typeof harnessFn>>) => {
	const pending = Effect.runPromise(harness.graph.publishFx(project));
	await vi.waitFor(() => expect(harness.sent).toHaveLength(1));
	expect(harness.sent[0]).toEqual({
		kind: "publish",
		requestId: 1,
		project,
	});
	harness.replyFn({
		status: "published",
		requestId: 1,
		projectId: project.projectId,
		revision: project.revision,
	});
	return await pending;
};
