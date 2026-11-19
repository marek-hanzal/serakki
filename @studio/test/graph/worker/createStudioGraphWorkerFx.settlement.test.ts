import { Cause, Effect, Exit } from "effect";
import { expect, it, vi } from "vitest";
import { readItemConnectionQueryFn } from "~studio/graph/fn/readItemConnectionQueryFn";
import { harnessFn, project, publishFn, resultFn } from "./createStudioGraphWorkerFx.test/fixtures";

const query = readItemConnectionQueryFn(101, "all");

it("continues a publication reply into a query before same-turn cancellation, retaining the worker", async () => {
	const harness = await harnessFn();
	const controller = new AbortController();
	try {
		const running = Effect.runPromiseExit(
			harness.graph
				.publishFx(project)
				.pipe(Effect.flatMap((snapshot) => snapshot.queryFx(query))),
			{
				signal: controller.signal,
			},
		);
		await vi.waitFor(() => expect(harness.sent).toHaveLength(1));
		harness.replyFn({
			status: "published",
			requestId: 1,
			projectId: project.projectId,
			revision: project.revision,
		});
		expect(harness.sent[1]).toEqual({
			kind: "query",
			requestId: 2,
			publicationId: 1,
			query,
		});
		controller.abort();
		const exit = await running;
		expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		expect(harness.sent.at(-1)).toEqual({
			kind: "cancel",
			requestId: 2,
		});
		expect(harness.terminateFn).not.toHaveBeenCalled();
	} finally {
		controller.abort();
		await harness.closeFn();
	}
});

it("retires a cancelled compilation before synchronously recovering a sibling on a new generation", async () => {
	const harness = await harnessFn();
	const controller = new AbortController();
	try {
		const snapshot = await publishFn(harness);
		const recovered = Effect.runPromiseExit(
			snapshot.queryFx(query).pipe(
				Effect.andThen(Effect.die("Cancelled generation unexpectedly replied.")),
				Effect.catch(() => harness.graph.publishFx(project)),
			),
		);
		const sibling = Effect.runPromiseExit(snapshot.queryFx(query));
		const cancelled = Effect.runPromiseExit(harness.graph.publishFx(project), {
			signal: controller.signal,
		});
		await vi.waitFor(() => expect(harness.sent).toHaveLength(4));
		controller.abort();
		expect(harness.terminateFn).toHaveBeenCalledOnce();
		expect(harness.sent[4]).toEqual({
			kind: "publish",
			requestId: 5,
			project,
		});
		const cancelledExit = await cancelled;
		expect(Exit.isFailure(cancelledExit) && Cause.hasInterruptsOnly(cancelledExit.cause)).toBe(
			true,
		);
		const siblingExit = await sibling;
		expect(Exit.isFailure(siblingExit) && Cause.squash(siblingExit.cause)).toMatchObject({
			_tag: "GraphWorkerError",
			message: "Graph publication compilation cancelled.",
		});
		harness.replyFn({
			status: "published",
			requestId: 5,
			projectId: project.projectId,
			revision: project.revision,
		});
		const recoveredExit = await recovered;
		expect(Exit.isSuccess(recoveredExit)).toBe(true);
		if (Exit.isFailure(recoveredExit)) throw new Error("Replacement publication failed.");
		const current = Effect.runPromise(recoveredExit.value.queryFx(query));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(6));
		harness.replyFn({
			status: "success",
			requestId: 6,
			publicationId: 5,
			result: resultFn(),
		});
		await expect(current).resolves.toEqual(resultFn());
	} finally {
		controller.abort();
		await harness.closeFn();
	}
});

it("closes terminal admission before failure callbacks synchronously try to publish again", async () => {
	const harness = await harnessFn();
	try {
		const snapshot = await publishFn(harness);
		let retries = 0;
		const first = Effect.runPromiseExit(
			snapshot.queryFx(query).pipe(
				Effect.catch(() => {
					retries += 1;
					return harness.graph.publishFx(project);
				}),
			),
		);
		const sibling = Effect.runPromiseExit(snapshot.queryFx(query));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(3));
		harness.failFn();
		expect(retries).toBe(1);
		for (const exit of await Promise.all([
			first,
			sibling,
		])) {
			expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toMatchObject({
				_tag: "GraphWorkerError",
				message: "Graph worker response could not be decoded.",
			});
		}
		expect(harness.sent).toHaveLength(3);
	} finally {
		await harness.closeFn();
	}
});

it("keeps a synchronous postMessage rejection typed and permits a later publication", async () => {
	const harness = await harnessFn();
	try {
		harness.postMessageFn.mockImplementationOnce(() => {
			throw new Error("Worker clone rejected");
		});
		const exit = await Effect.runPromiseExit(harness.graph.publishFx(project));
		expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(false);
		expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toMatchObject({
			_tag: "GraphWorkerError",
			message: "Worker clone rejected",
		});
		const next = Effect.runPromise(harness.graph.publishFx(project));
		await vi.waitFor(() => expect(harness.sent).toHaveLength(1));
		harness.replyFn({
			status: "published",
			requestId: 2,
			projectId: project.projectId,
			revision: project.revision,
		});
		await next;
		expect(harness.terminateFn).not.toHaveBeenCalled();
	} finally {
		await harness.closeFn();
	}
});
