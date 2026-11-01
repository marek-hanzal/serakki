import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import type { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";

export namespace assertLineEnqueueConditionsFx {
	export interface Props {
		readonly resolution: resolveLineStartFx.Result;
	}
}

/** Queue admission can wait for missing material, but never spends or reserves Counter payments. */
export const assertLineEnqueueConditionsFx = Effect.fn("assertLineEnqueueConditionsFx")(function* ({
	resolution,
}: assertLineEnqueueConditionsFx.Props) {
	const identity = {
		ownerItemId: resolution.ownerItemId,
		executionUid: resolution.executionUid,
	};
	if (resolution.run.runtimeMs === undefined)
		return yield* new LineRunUnavailableError({
			...identity,
			reason: "invalid-runtime",
		});
	if (!resolution.run.enable)
		return yield* new LineRunUnavailableError({
			...identity,
			reason: "disabled",
		});
	const inputIndex = resolution.run.input.findIndex(({ resolution }) =>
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
