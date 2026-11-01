import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";

/** Assigns admitted world time without earning simulation time or restarting unchanged presentation. */
export const setRuntimeGameTimeFn = ({
	runtime,
	time,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly time: GameTimeSchema.Type;
}): RuntimeSchema.Type =>
	runtime.time === time
		? runtime
		: {
				...runtime,
				time,
			};
