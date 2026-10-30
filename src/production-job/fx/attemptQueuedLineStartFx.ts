import type { ItemStackDepthExceededError } from "~/item-stack/error/ItemStackDepthExceededError";
import type { ItemOutcomeMergeUnavailableError } from "~/outcome/error/ItemOutcomeMergeUnavailableError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { Effect } from "effect";
import { isLineAdmissionOpenFn } from "~/production-line/fn/isLineAdmissionOpenFn";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { LineRunUnavailableError } from "~/production-line/error/LineRunUnavailableError";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { autofillLineInputsRuntimeFx } from "~/production-input/fx/autofillLineInputsRuntimeFx";
import { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";
import { startQueuedLineRuntimeFx } from "./startQueuedLineRuntimeFx";

export namespace attemptQueuedLineStartFx {
	export interface Props {
		requestId: IdSchema.Type;
		runtime: RuntimeSchema.Type;
	}

	export type Result =
		| {
				type: "empty";
				runtime: RuntimeSchema.Type;
		  }
		| {
				type: "blocked";
				error:
					| ItemNotOnBoardError
					| LineRunUnavailableError
					| PlacementUnavailableError
					| SpaceNotFoundError
					| ItemOutcomeMergeUnavailableError
					| ItemStackDepthExceededError;
				runtime: RuntimeSchema.Type;
		  }
		| {
				type: "delivery-scheduled" | "material-selected";
				facts: readonly EngineFact[];
				runtime: RuntimeSchema.Type;
		  }
		| {
				type: "started";
				facts: readonly EngineFact[];
				job: JobSchema.Type;
				runtime: RuntimeSchema.Type;
		  };
}

/**
 * Attempts one exact live request or classifies a transient block.
 *
 * The request is removed only from the immutable start candidate. Any rejected start returns the
 * original runtime with the exact row intact.
 */
export const attemptQueuedLineStartFx = Effect.fn("attemptQueuedLineStartFx")(function* ({
	requestId,
	runtime,
}: attemptQueuedLineStartFx.Props) {
	const request = runtime.jobQueue.find((candidate) => candidate.id === requestId);
	if (request === undefined)
		return {
			type: "empty",
			runtime,
		} satisfies attemptQueuedLineStartFx.Result;
	return yield* Effect.gen(function* () {
		const result = yield* startQueuedLineRuntimeFx({
			request,
			runtime,
		});
		if (result.type === "incomplete") {
			const owner = runtime.items.find((item) => item.id === request.ownerItemId);
			if (
				(owner !== undefined &&
					!isLineAdmissionOpenFn({
						owner,
						lineUid: request.lineUid,
					})) ||
				runtime.jobQueue.some(
					(candidate) =>
						candidate.ownerItemId === request.ownerItemId &&
						candidate.lineUid === request.lineUid &&
						candidate.materialSelected,
				)
			)
				return {
					type: "blocked",
					runtime,
					error: new LineRunUnavailableError({
						ownerItemId: request.ownerItemId,
						lineUid: request.lineUid,
					}),
				} as const;
			const autofill = yield* autofillLineInputsRuntimeFx({
				ownerItemId: request.ownerItemId,
				lineUid: request.lineUid,
				runtime,
			});
			const adoptsDeliveries =
				autofill.result.remainingMissingQuantity === 0 &&
				readLineInputDeliveryClaimsFn({
					ownerItemId: request.ownerItemId,
					lineUid: request.lineUid,
					runtime,
				}).length > 0;
			if (autofill.result.scheduledQuantity > 0 || adoptsDeliveries) {
				return {
					type:
						autofill.result.scheduledQuantity > 0
							? "delivery-scheduled"
							: "material-selected",
					facts: autofill.facts,
					runtime: {
						...autofill.runtime,
						jobQueue: autofill.runtime.jobQueue.map((candidate) =>
							candidate.id === request.id &&
							autofill.result.remainingMissingQuantity === 0
								? {
										...candidate,
										materialSelected: true,
									}
								: candidate,
						),
					},
				} satisfies attemptQueuedLineStartFx.Result;
			}
			return {
				type: "blocked",
				error: new LineRunUnavailableError({
					ownerItemId: request.ownerItemId,
					lineUid: request.lineUid,
				}),
				runtime,
			} satisfies attemptQueuedLineStartFx.Result;
		}
		return {
			type: "started",
			facts: result.facts,
			job: result.job,
			runtime: result.runtime,
		} satisfies attemptQueuedLineStartFx.Result;
	}).pipe(
		Effect.catchTags({
			ItemStackDepthExceededError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies attemptQueuedLineStartFx.Result),
			ItemOutcomeMergeUnavailableError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies attemptQueuedLineStartFx.Result),
			// Final-unit spending may need Board capacity for the payer's terminal
			// settlement. Keep that rejected candidate local to this request too.
			SpaceNotFoundError: (error) =>
				Effect.succeed({
					type: "blocked",
					error,
					runtime,
				} satisfies attemptQueuedLineStartFx.Result),
			PlacementUnavailableError: (error) =>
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
