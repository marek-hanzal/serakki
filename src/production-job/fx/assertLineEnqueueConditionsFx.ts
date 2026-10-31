import { Effect } from "effect";
import type { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { LineRunUnavailableError } from "~/production-job/error/LineRunUnavailableError";

export namespace assertLineEnqueueConditionsFx {
	export interface Props {
		readonly resolution: resolveLineStartFx.Result;
	}
}

/** Queue admission can wait for missing material, but not for unavailable Conditions or duration. */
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
});
