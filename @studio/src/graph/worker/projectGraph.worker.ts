import { Effect } from "effect";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { GraphWorkerError } from "~studio/graph/error/GraphWorkerError";
import type { ProjectGraphSnapshot } from "~studio/graph/type/ProjectGraphSnapshot";
import type { GraphWorkerRequest } from "~studio/graph/type/GraphWorkerRequest";
import type { GraphWorkerResponse } from "~studio/graph/type/GraphWorkerResponse";

// Publication replaces the active reader, not snapshots already captured by in-flight queries.
const graphPromise = Effect.runPromise(createProjectGraphFx());
let publication:
	| {
			readonly id: number;
			readonly snapshot: ProjectGraphSnapshot;
	  }
	| undefined;
const requests = new Map<number, AbortController>();
self.onmessage = ({ data }: MessageEvent<GraphWorkerRequest>) => {
	if (data.kind === "cancel") {
		requests.get(data.requestId)?.abort();
		return;
	}
	const controller = new AbortController();
	requests.set(data.requestId, controller);
	void graphPromise
		.then((graph) =>
			Effect.runPromise(
				Effect.gen(function* (): Effect.fn.Return<GraphWorkerResponse, unknown> {
					if (data.kind === "publish") {
						const snapshot = yield* graph.publishFx(data.project);
						publication = {
							id: data.requestId,
							snapshot,
						};
						return {
							requestId: data.requestId,
							status: "published",
							projectId: snapshot.projectId,
							revision: snapshot.revision,
						};
					}
					const captured = publication;
					if (captured?.id !== data.publicationId)
						return yield* Effect.fail(
							new GraphWorkerError({
								message:
									"Graph publication is no longer current. Publish the project before querying.",
							}),
						);
					const result = yield* captured.snapshot.queryFx(data.query);
					return {
						requestId: data.requestId,
						status: "success",
						publicationId: captured.id,
						result,
					};
				}),
				{
					signal: controller.signal,
				},
			),
		)
		.then((response) => {
			if (!controller.signal.aborted) self.postMessage(response);
		})
		.catch((cause: unknown) => {
			if (!controller.signal.aborted)
				self.postMessage({
					requestId: data.requestId,
					status: "error",
					message: cause instanceof Error ? cause.message : String(cause),
				} satisfies GraphWorkerResponse);
		})
		.finally(() => requests.delete(data.requestId));
};
