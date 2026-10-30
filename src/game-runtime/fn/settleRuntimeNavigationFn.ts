import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

/** Records the final navigation of one command or complete fixed step, never its draft hops. */
export const settleRuntimeNavigationFn = ({
	previousRuntime,
	runtime,
}: {
	readonly previousRuntime: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}): RuntimeSchema.Type =>
	runtime.currentSpace === previousRuntime.currentSpace ||
	!Object.hasOwn(runtime.spaceUidByInstance, previousRuntime.currentSpace)
		? runtime
		: {
				...runtime,
				previousSpace: previousRuntime.currentSpace,
			};
