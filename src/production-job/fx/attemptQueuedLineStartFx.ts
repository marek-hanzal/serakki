import { Effect } from "effect";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { startQueuedLineRuntimeFx } from "./startQueuedLineRuntimeFx";

export namespace attemptQueuedLineStartFx {
	export interface Props {
		readonly requestId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}
	export type Result =
		| {
				readonly type: "empty";
				readonly runtime: RuntimeSchema.Type;
		  }
		| {
				readonly type: "blocked";
				readonly error: LineRunUnavailableError | SpaceNotFoundError;
				readonly runtime: RuntimeSchema.Type;
		  }
		| {
				readonly type: "started";
				readonly facts: readonly EngineFact[];
				readonly job: JobSchema.Type;
				readonly runtime: RuntimeSchema.Type;
		  };
}

/** A blocked request retains its exact intent and leaves every material available to competitors. */
export const attemptQueuedLineStartFx = Effect.fnUntraced(function* ({
	requestId,
	runtime,
}: attemptQueuedLineStartFx.Props) {
	const request = runtime.jobQueue.find((entry) => entry.id === requestId);
	if (request === undefined)
		return {
			type: "empty",
			runtime,
		} satisfies attemptQueuedLineStartFx.Result;
	return yield* startQueuedLineRuntimeFx({
		request,
		runtime,
	}).pipe(
		Effect.catchTags({
			SpaceNotFoundError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies attemptQueuedLineStartFx.Result),
			LineRunUnavailableError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies attemptQueuedLineStartFx.Result),
		}),
	);
});
