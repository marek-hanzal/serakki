import { Effect } from "effect";
import ProjectGraphWorker from "~/graph/worker/projectGraph.worker.ts?worker";
import { GraphWorkerError } from "~/graph/error/GraphWorkerError";
import type { GraphResult } from "~/graph/type/GraphResult";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import type { GraphWorkerRequest, GraphWorkerResponse } from "./GraphWorkerProtocol";
import type { Project } from "~/project-authoring/type/Project";

export interface EditorGraphSnapshot {
	readonly queryFx: (
		query: GraphQuerySchema.Type,
	) => Effect.Effect<GraphResult, GraphWorkerError>;
}

export interface EditorGraphWorker {
	readonly publishFx: (project: Project) => Effect.Effect<EditorGraphSnapshot, GraphWorkerError>;
}

/** One scoped Worker; project publication and independently cancellable queries have separate messages. */
export const createEditorGraphWorkerFx = Effect.fn("createEditorGraphWorkerFx")(function* (
	spawnFn: () => Worker = () => new ProjectGraphWorker(),
) {
	const worker = yield* Effect.try({
		try: spawnFn,
		catch: (cause) =>
			new GraphWorkerError({
				message: String(cause),
			}),
	});
	let nextRequestId = 0;
	let failure: string | undefined;
	const pending = new Map<
		number,
		{
			readonly completeFn: (response: GraphWorkerResponse) => void;
			readonly failFn: (message: string) => void;
		}
	>();
	const failAllFn = (message: string) => {
		failure = message;
		for (const request of [
			...pending.values(),
		])
			request.failFn(message);
	};
	const onMessageFn = ({ data }: MessageEvent<GraphWorkerResponse>) =>
		pending.get(data.requestId)?.completeFn(data);
	const onErrorFn = (event: ErrorEvent) => failAllFn(event.message || "Graph worker failed.");
	const onMessageErrorFn = () => failAllFn("Graph worker response could not be decoded.");
	worker.addEventListener("message", onMessageFn);
	worker.addEventListener("error", onErrorFn);
	worker.addEventListener("messageerror", onMessageErrorFn);
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			failAllFn("Graph worker session closed.");
			worker.removeEventListener("message", onMessageFn);
			worker.removeEventListener("error", onErrorFn);
			worker.removeEventListener("messageerror", onMessageErrorFn);
			worker.terminate();
		}),
	);
	const sendFx = (requestFn: (requestId: number) => GraphWorkerRequest) =>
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
					const requestId = ++nextRequestId;
					const cleanUpFn = () => {
						pending.delete(requestId);
						signal.removeEventListener("abort", abortFn);
					};
					const abortFn = () => {
						cleanUpFn();
						try {
							worker.postMessage({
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
						worker.postMessage(requestFn(requestId));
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
	const publishFx = Effect.fn("EditorGraphWorker.publishFx")(function* (project: Project) {
		const { projectId, revision } = project;
		const published = yield* sendFx((requestId) => ({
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
			const response = yield* sendFx((requestId) => ({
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
