import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import type { LineRun } from "~/production-job/type/LineRun";
import { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";

export namespace assertLineEnqueueConditionsFx {
	export type Props = Pick<
		LineRun.Resolution,
		"ownerItemId" | "executionUid" | "runtimeMs" | "available" | "input"
	>;
}

/** Queue admission can wait for missing material, but never spends or reserves Counter payments. */
export const assertLineEnqueueConditionsFx = Effect.fnUntraced(function* ({
	ownerItemId,
	executionUid,
	runtimeMs,
	available,
	input,
}: assertLineEnqueueConditionsFx.Props) {
	const identity = {
		ownerItemId,
		executionUid,
	};
	if (runtimeMs === undefined)
		return yield* new LineRunUnavailableError({
			...identity,
			reason: "invalid-runtime",
		});
	if (!available)
		return yield* new LineRunUnavailableError({
			...identity,
			reason: "disabled",
		});
	const inputIndex = input.findIndex(({ resolution }) =>
		isMatching(
			{
				type: "counter",
				ready: false,
			},
			resolution,
		),
	);
	if (inputIndex !== -1)
		return yield* new LineRunUnavailableError({
			...identity,
			reason: "input-unavailable",
			inputIndex,
		});
});
