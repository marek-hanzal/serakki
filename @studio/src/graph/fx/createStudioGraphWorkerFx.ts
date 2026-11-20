import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import projectGraphWorkerUrl from "~studio/graph/worker/projectGraph.worker.ts?worker&url";
import { GraphWorkerError } from "~studio/graph/error/GraphWorkerError";
import type { GraphQuerySchema } from "~studio/graph/schema/GraphQuerySchema";
import type { GraphWorkerRequest } from "~studio/graph/type/GraphWorkerRequest";
import type { GraphWorkerResponse } from "~studio/graph/type/GraphWorkerResponse";
import type { StudioGraphSnapshot } from "~studio/graph/type/StudioGraphSnapshot";
import type { StudioGraphWorker } from "~studio/graph/type/StudioGraphWorker";

/**
 * Scoped worker owner; cancelling compilation retires its generation, cancelling a query does not.
 *
 * Synchronous compilation cannot receive a queued cancel message, so an interrupted publication
 * terminates the native worker: its pending requests fail, its readers become stale and the next
 * publication lazily starts a fresh worker. The worker receives the Project once per publication
 * and later queries carry only the publication ID. Request IDs own cancellation and reply delivery;
 * publication ID plus project/revision reject stale replies even at an unchanged revision marker.
 */
export const createStudioGraphWorkerFx = Effect.fn("createStudioGraphWorkerFx")(function* () {
	let worker: Worker | undefined;
	let bootstrapUrl: string | undefined;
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
			// A same-origin module can import the CDN entry; Worker cannot start there directly.
			bootstrapUrl ??= URL.createObjectURL(
				new Blob(
					[
						`import ${JSON.stringify(new URL(projectGraphWorkerUrl, import.meta.url).href)};`,
					],
					{
						type: "text/javascript",
					},
				),
			);
			const target = new Worker(bootstrapUrl, {
				type: "module",
			});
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
			if (bootstrapUrl !== undefined) URL.revokeObjectURL(bootstrapUrl);
		}),
	);
	yield* spawnWorkerFx;
	const sendFx = (target: Worker, requestFn: (requestId: number) => GraphWorkerRequest) =>
		Effect.callback<
			Exclude<
				GraphWorkerResponse,
				{
					status: "error";
				}
			>,
			GraphWorkerError
		>((resumeFn) => {
			const failFn = (cause: unknown) =>
				resumeFn(
					Effect.fail(
						new GraphWorkerError({
							message: cause instanceof Error ? cause.message : String(cause),
						}),
					),
				);
			if (failure !== undefined) return failFn(failure);
			if (worker !== target) return failFn("Graph publication is no longer current.");
			const requestId = ++nextRequestId;
			try {
				const request = requestFn(requestId);
				pending.set(requestId, {
					completeFn: (response) => {
						// Resuming may synchronously send or retire work; release this request first.
						pending.delete(requestId);
						if (response.status === "error") failFn(response.message);
						else resumeFn(Effect.succeed(response));
					},
					failFn: (message) => {
						pending.delete(requestId);
						failFn(message);
					},
				});
				target.postMessage(request);
				return Effect.sync(() => {
					pending.delete(requestId);
					// A busy synchronous compiler cannot receive a cancel message. Retire its
					// native thread; the next publication lazily gets a fresh generation.
					if (request.kind === "publish") {
						retireWorkerFn(target);
						failPendingFn("Graph publication compilation cancelled.");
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
				});
			} catch (cause) {
				pending.delete(requestId);
				failFn(cause);
			}
		});
	const publishFx = Effect.fn("StudioGraphWorker.publishFx")(function* (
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
		const queryFx = Effect.fn("StudioGraphSnapshot.queryFx")(function* (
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
		} satisfies StudioGraphSnapshot;
	});
	return {
		publishFx,
	} satisfies StudioGraphWorker;
});
