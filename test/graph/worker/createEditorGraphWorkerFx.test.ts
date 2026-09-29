import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createEditorGraphWorkerFx } from "~/graph/worker/createEditorGraphWorkerFx";
import { readItemConnectionQueryFn } from "~/graph/fn/readItemConnectionQueryFn";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphWorkerResponse } from "~/graph/worker/GraphWorkerProtocol";
import { projectFn } from "../fx/createProjectGraphFx.test/fixtures";

vi.mock("~/graph/worker/projectGraph.worker.ts?worker", () => ({
	default: vi.fn(),
}));
const project = {
	...projectFn([]),
	projectId: "project",
	revision: 3,
};
const resultFn = (revision = 3): GraphResult => ({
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
const harnessFn = async () => {
	const sent: unknown[] = [];
	const terminateFn = vi.fn();
	class TestWorker extends EventTarget implements Worker {
		onerror = null;
		onmessage = null;
		onmessageerror = null;
		postMessage(message: unknown) {
			sent.push(message);
		}
		terminate() {
			terminateFn();
		}
	}
	const workers: TestWorker[] = [];
	const scope = Effect.runSync(Scope.make());
	const graph = await Effect.runPromise(
		createEditorGraphWorkerFx(() => {
			const worker = new TestWorker();
			workers.push(worker);
			return worker;
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	return {
		graph,
		sent,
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

const publishFn = async (harness: Awaited<ReturnType<typeof harnessFn>>) => {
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

it("multiplexes out-of-order replies and cancels only the superseded request", async () => {
	const harness = await harnessFn();
	try {
		const snapshot = await publishFn(harness);
		const controller = new AbortController();
		const cancelled = Effect.runPromise(
			snapshot.queryFx(readItemConnectionQueryFn("A", "all")),
			{
				signal: controller.signal,
			},
		).catch(() => "cancelled");
		const sibling = Effect.runPromise(snapshot.queryFx(readItemConnectionQueryFn("B", "all")));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(3));
		controller.abort();
		await expect(cancelled).resolves.toBe("cancelled");
		expect(harness.sent).toContainEqual({
			kind: "cancel",
			requestId: 2,
		});
		harness.replyFn({
			requestId: 3,
			status: "success",
			publicationId: 1,
			result: resultFn(),
		});
		await expect(sibling).resolves.toEqual(resultFn());
		// A late response for the cancelled request must not settle a newer request.
		const latest = Effect.runPromise(snapshot.queryFx(readItemConnectionQueryFn("C", "all")));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(5));
		harness.replyFn({
			requestId: 2,
			status: "success",
			publicationId: 1,
			result: resultFn(1),
		});
		harness.replyFn({
			requestId: 4,
			status: "success",
			publicationId: 1,
			result: resultFn(),
		});
		await expect(latest).resolves.toEqual(resultFn());
		expect(
			harness.sent.filter(
				(value) =>
					typeof value === "object" &&
					value !== null &&
					Reflect.get(value, "kind") === "publish",
			),
		).toHaveLength(1);
		for (const message of harness.sent.slice(1)) expect(message).not.toHaveProperty("project");
		expect(harness.terminateFn).not.toHaveBeenCalled();
	} finally {
		await harness.closeFn();
	}
	expect(harness.terminateFn).toHaveBeenCalledTimes(1);
});

it("rejects wrong revisions and closes all pending and future requests after a terminal worker failure", async () => {
	const harness = await harnessFn();
	try {
		const snapshot = await publishFn(harness);
		const mismatch = Effect.runPromise(
			snapshot.queryFx(readItemConnectionQueryFn("A", "all")),
		).catch((error: unknown) => String(error));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(2));
		harness.replyFn({
			requestId: 2,
			status: "success",
			publicationId: 1,
			result: resultFn(2),
		});
		expect(await mismatch).toContain("another project revision");
		const wrongPublication = Effect.runPromise(
			snapshot.queryFx(readItemConnectionQueryFn("A", "all")),
		).catch((error: unknown) => String(error));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(3));
		harness.replyFn({
			requestId: 3,
			status: "success",
			publicationId: 99,
			result: resultFn(),
		});
		expect(await wrongPublication).toContain("publication");
		const pending = Effect.runPromise(
			snapshot.queryFx(readItemConnectionQueryFn("A", "all")),
		).catch((error: unknown) => String(error));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(4));
		harness.failFn();
		expect(await pending).toContain("could not be decoded");
		await expect(
			Effect.runPromise(snapshot.queryFx(readItemConnectionQueryFn("B", "all"))),
		).rejects.toThrow("could not be decoded");
		expect(harness.sent).toHaveLength(4);
	} finally {
		await harness.closeFn();
	}
});

it("settles pending callers when the owning project scope closes", async () => {
	const harness = await harnessFn();
	const snapshot = await publishFn(harness);
	const pending = Effect.runPromise(
		snapshot.queryFx(readItemConnectionQueryFn("A", "all")),
	).catch((error: unknown) => String(error));
	await vi.waitFor(() => expect(harness.sent).toHaveLength(2));
	await harness.closeFn();
	expect(await pending).toContain("session closed");
	expect(harness.terminateFn).toHaveBeenCalledTimes(1);
});

it("cancels a publication without allowing its late acknowledgement to bind the next reader", async () => {
	const harness = await harnessFn();
	try {
		const controller = new AbortController();
		const obsolete = Effect.runPromise(harness.graph.publishFx(project), {
			signal: controller.signal,
		}).catch(() => "cancelled");
		await vi.waitFor(() => expect(harness.sent).toHaveLength(1));
		controller.abort();
		await expect(obsolete).resolves.toBe("cancelled");
		expect(harness.terminateFn).toHaveBeenCalledTimes(1);
		const current = Effect.runPromise(
			harness.graph.publishFx({
				...project,
			}),
		);
		await vi.waitFor(() => expect(harness.sent).toHaveLength(2));
		harness.replyFn(
			{
				status: "published",
				requestId: 1,
				projectId: project.projectId,
				revision: project.revision,
			},
			0,
		);
		harness.replyFn({
			status: "published",
			requestId: 2,
			projectId: project.projectId,
			revision: project.revision,
		});
		const snapshot = await current;
		const query = readItemConnectionQueryFn("A", "all");
		const reply = Effect.runPromise(snapshot.queryFx(query));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(3));
		expect(harness.sent[2]).toEqual({
			kind: "query",
			requestId: 3,
			publicationId: 2,
			query,
		});
		harness.replyFn({
			status: "success",
			requestId: 3,
			publicationId: 2,
			result: resultFn(),
		});
		await expect(reply).resolves.toEqual(resultFn());
		const wrong = Effect.runPromise(harness.graph.publishFx(project).pipe(Effect.flip));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(4));
		harness.replyFn({
			status: "published",
			requestId: 4,
			projectId: "other",
			revision: project.revision,
		});
		expect((await wrong)._tag).toBe("GraphWorkerError");
	} finally {
		await harness.closeFn();
	}
	expect(harness.terminateFn).toHaveBeenCalledTimes(2);
	await expect(Effect.runPromise(harness.graph.publishFx(project))).rejects.toThrow(
		"session closed",
	);
	expect(harness.terminateFn).toHaveBeenCalledTimes(2);
});
