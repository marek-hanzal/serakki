import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import ProjectGraphWorker from "~/graph/worker/projectGraph.worker.ts?worker";
import { GraphWorkerError } from "~/graph/error/GraphWorkerError";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import type { GraphWorkerRequest, GraphWorkerResponse } from "./GraphWorkerProtocol";

export interface EditorGraphSnapshot {
	readonly queryFx: (
		query: GraphQuerySchema.Type,
	) => Effect.Effect<GraphResult, GraphWorkerError>;
}

export interface EditorGraphWorker {
	readonly publishFx: (
		project: ProjectPayloadSchema.Type,
	) => Effect.Effect<EditorGraphSnapshot, GraphWorkerError>;
}

/** Scoped worker owner; cancelling compilation retires its generation, cancelling a query does not. */
export const createEditorGraphWorkerFx = Effect.fn("createEditorGraphWorkerFx")(function* (
	spawnFn: () => Worker = () => new ProjectGraphWorker(),
) {
	let worker: Worker | undefined;
	let nextRequestId = 0;
	let failure: string | undefined;
	const pending = new Map<
		number,
		{
			readonly completeFn: (response: GraphWorkerResponse) => void;
			readonly failFn: (message: string) => void;
		}
	>();
	const failPendingFn = (message: string) => {
		for (const request of [
			...pending.values(),
		])
			request.failFn(message);
	};
	const failAllFn = (message: string) => {
		failure = message;
		failPendingFn(message);
	};
	const onMessageFn = ({ data }: MessageEvent<GraphWorkerResponse>) =>
		pending.get(data.requestId)?.completeFn(data);
	const onErrorFn = (event: ErrorEvent) => failAllFn(event.message || "Graph worker failed.");
	const onMessageErrorFn = () => failAllFn("Graph worker response could not be decoded.");
	const retireWorkerFn = (target: Worker) => {
		target.removeEventListener("message", onMessageFn);
		target.removeEventListener("error", onErrorFn);
		target.removeEventListener("messageerror", onMessageErrorFn);
		target.terminate();
		if (worker === target) worker = undefined;
	};
	const spawnWorkerFx = Effect.try({
		try: () => {
			const target = spawnFn();
			target.addEventListener("message", onMessageFn);
			target.addEventListener("error", onErrorFn);
			target.addEventListener("messageerror", onMessageErrorFn);
			worker = target;
			return target;
		},
		catch: (cause) =>
			new GraphWorkerError({
				message: String(cause),
			}),
	});
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			failAllFn("Graph worker session closed.");
			if (worker !== undefined) retireWorkerFn(worker);
		}),
	);
	yield* spawnWorkerFx;
	const sendFx = (target: Worker, requestFn: (requestId: number) => GraphWorkerRequest) =>
		Effect.tryPromise({
			try: (signal) =>
				new Promise<
					Exclude<
						GraphWorkerResponse,
						{
							status: "error";
						}
					>
				>((resolveFn, rejectFn) => {
					if (failure !== undefined) {
						rejectFn(new Error(failure));
						return;
					}
					if (worker !== target) {
						rejectFn(new Error("Graph publication is no longer current."));
						return;
					}
					const requestId = ++nextRequestId;
					const request = requestFn(requestId);
					const cleanUpFn = () => {
						pending.delete(requestId);
						signal.removeEventListener("abort", abortFn);
					};
					const abortFn = () => {
						cleanUpFn();
						// A busy synchronous compiler cannot receive a cancel message. Retire its
						// native thread; the next publication lazily gets a fresh generation.
						if (request.kind === "publish") {
							retireWorkerFn(target);
							failPendingFn("Graph publication compilation cancelled.");
							rejectFn(new Error("Graph request cancelled."));
							return;
						}
						try {
							target.postMessage({
								kind: "cancel",
								requestId,
							} satisfies GraphWorkerRequest);
						} catch (cause) {
							failAllFn(cause instanceof Error ? cause.message : String(cause));
						}
						rejectFn(new Error("Graph request cancelled."));
					};
					pending.set(requestId, {
						completeFn: (response) => {
							cleanUpFn();
							if (response.status === "error") rejectFn(new Error(response.message));
							else resolveFn(response);
						},
						failFn: (message) => {
							cleanUpFn();
							rejectFn(new Error(message));
						},
					});
					signal.addEventListener("abort", abortFn, {
						once: true,
					});
					if (signal.aborted) {
						abortFn();
						return;
					}
					try {
						target.postMessage(request);
					} catch (cause) {
						cleanUpFn();
						rejectFn(cause);
					}
				}),
			catch: (cause) =>
				new GraphWorkerError({
					message: cause instanceof Error ? cause.message : String(cause),
				}),
		});
	const publishFx = Effect.fn("EditorGraphWorker.publishFx")(function* (
		project: ProjectPayloadSchema.Type,
	) {
		if (failure !== undefined)
			return yield* Effect.fail(
				new GraphWorkerError({
					message: failure,
				}),
			);
		const target = worker ?? (yield* spawnWorkerFx);
		const { projectId, revision } = project;
		const published = yield* sendFx(target, (requestId) => ({
			kind: "publish",
			requestId,
			project,
		}));
		if (
			published.status !== "published" ||
			published.projectId !== projectId ||
			published.revision !== revision
		)
			return yield* Effect.fail(
				new GraphWorkerError({
					message: "Graph worker acknowledged another project revision.",
				}),
			);
		const publicationId = published.requestId;
		const queryFx = Effect.fn("EditorGraphSnapshot.queryFx")(function* (
			query: GraphQuerySchema.Type,
		) {
			const response = yield* sendFx(target, (requestId) => ({
				kind: "query",
				requestId,
				publicationId,
				query,
			}));
			if (
				response.status !== "success" ||
				response.publicationId !== publicationId ||
				response.result.projectId !== projectId ||
				response.result.revision !== revision
			)
				return yield* Effect.fail(
					new GraphWorkerError({
						message: "Graph worker returned another project revision or publication.",
					}),
				);
			return response.result;
		});
		return {
			queryFx,
		} satisfies EditorGraphSnapshot;
	});
	return {
		publishFx,
	} satisfies EditorGraphWorker;
});
