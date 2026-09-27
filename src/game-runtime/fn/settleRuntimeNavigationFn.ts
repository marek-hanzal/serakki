import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { isSpaceRetainedFn } from "~/space/fn/isSpaceRetainedFn";

/** Records the final navigation of one command or complete fixed step, never its draft hops. */
export const settleRuntimeNavigationFn = ({
	previousRuntime,
	runtime,
}: {
	readonly previousRuntime: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}): RuntimeSchema.Type =>
	runtime.currentSpace === previousRuntime.currentSpace ||
	!isSpaceRetainedFn({
		space: previousRuntime.currentSpace,
		previousRuntime,
		runtime,
	})
		? runtime
		: {
				...runtime,
				previousSpace: previousRuntime.currentSpace,
			};
