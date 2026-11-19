import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { readItemConnectionQueryFn } from "~studio/graph/fn/readItemConnectionQueryFn";
import { harnessFn, publishFn, project, resultFn } from "./createStudioGraphWorkerFx.test/fixtures";
import { createStudioGraphWorkerFx } from "~studio/graph/fx/createStudioGraphWorkerFx";

it("starts the CDN graph through an owned module URL and retires the worker before revoking it", async () => {
	const lifetime: string[] = [];
	const spawned: {
		url: string | URL;
		options?: WorkerOptions;
	}[] = [];
	const createUrl = vi
		.spyOn(URL, "createObjectURL")
		.mockReturnValue("blob:https://app.example/graph");
	vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {
		lifetime.push("revoke");
	});
	class BrowserWorker extends EventTarget {
		constructor(url: string | URL, options?: WorkerOptions) {
			super();
			spawned.push({
				url,
				options,
			});
		}
		terminate() {
			lifetime.push("terminate");
		}
	}
	vi.stubGlobal("Worker", BrowserWorker);
	const scope = Scope.makeUnsafe();
	try {
		await Effect.runPromise(
			createStudioGraphWorkerFx().pipe(Effect.provideService(Scope.Scope, scope)),
		);
		expect(spawned).toEqual([
			{
				url: "blob:https://app.example/graph",
				options: {
					type: "module",
				},
			},
		]);
		const script = createUrl.mock.calls[0]?.[0];
		if (!(script instanceof Blob)) throw new Error("Expected an owned worker bootstrap.");
		expect(await script.text()).toBe('import "https://cdn.example/graph.worker.js";');
		expect(lifetime).toEqual([]);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	}
	expect(lifetime).toEqual([
		"terminate",
		"revoke",
	]);
});

it("multiplexes out-of-order replies and cancels only the superseded request", async () => {
	const harness = await harnessFn();
	try {
		const snapshot = await publishFn(harness);
		const controller = new AbortController();
		const cancelled = Effect.runPromise(
			snapshot.queryFx(readItemConnectionQueryFn(101, "all")),
			{
				signal: controller.signal,
			},
		).catch(() => "cancelled");
		const sibling = Effect.runPromise(snapshot.queryFx(readItemConnectionQueryFn(102, "all")));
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
		const latest = Effect.runPromise(snapshot.queryFx(readItemConnectionQueryFn(103, "all")));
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
			snapshot.queryFx(readItemConnectionQueryFn(101, "all")),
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
			snapshot.queryFx(readItemConnectionQueryFn(101, "all")),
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
			snapshot.queryFx(readItemConnectionQueryFn(101, "all")),
		).catch((error: unknown) => String(error));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(4));
		harness.failFn();
		expect(await pending).toContain("could not be decoded");
		await expect(
			Effect.runPromise(snapshot.queryFx(readItemConnectionQueryFn(102, "all"))),
		).rejects.toThrow("could not be decoded");
		expect(harness.sent).toHaveLength(4);
	} finally {
		await harness.closeFn();
	}
});

it("rejects work bound to a retired generation and closes the replacement with its scope", async () => {
	const harness = await harnessFn();
	try {
		const snapshot = await publishFn(harness);
		const query = readItemConnectionQueryFn(101, "all");
		const pending = Effect.runPromise(snapshot.queryFx(query).pipe(Effect.flip));
		const controller = new AbortController();
		const publication = Effect.runPromise(harness.graph.publishFx(project), {
			signal: controller.signal,
		}).catch(() => "cancelled");
		await vi.waitFor(() => expect(harness.sent).toHaveLength(3));
		controller.abort();
		expect(await publication).toBe("cancelled");
		expect((await pending)._tag).toBe("GraphWorkerError");
		expect(harness.terminateFn).toHaveBeenCalledTimes(1);
		const stale = await Effect.runPromise(snapshot.queryFx(query).pipe(Effect.flip));
		expect(stale._tag).toBe("GraphWorkerError");
		expect(stale.message).toContain("no longer current");
		expect(harness.sent).toHaveLength(3);
		const replacement = Effect.runPromise(harness.graph.publishFx(project));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(4));
		harness.replyFn({
			status: "published",
			requestId: 4,
			projectId: project.projectId,
			revision: project.revision,
		});
		const current = await replacement;
		const latest = Effect.runPromise(current.queryFx(query).pipe(Effect.flip));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(5));
		await harness.closeFn();
		const closed = await latest;
		expect(closed._tag).toBe("GraphWorkerError");
		expect(closed.message).toContain("session closed");
		expect(harness.terminateFn).toHaveBeenCalledTimes(2);
		await expect(Effect.runPromise(harness.graph.publishFx(project))).rejects.toThrow(
			"session closed",
		);
		expect(harness.sent).toHaveLength(5);
	} finally {
		await harness.closeFn();
	}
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
		const query = readItemConnectionQueryFn(101, "all");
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
});
