import { CheatModeFx } from "~/game-runtime/context/CheatModeFx";
import { Effect } from "effect";
import { CheatModeDisabledError } from "~/game-cheat/error/CheatModeDisabledError";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import { setRuntimeGameTimeFn } from "~/game-time/fn/setRuntimeGameTimeFn";

/** Retimes this world without advancing production, schedules or playback mode. */
export const setGameTimeFx = Effect.fnUntraced(function* (time: GameTimeSchema.Type) {
	yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			if (!(yield* yield* CheatModeFx))
				return yield* Effect.fail(
					new CheatModeDisabledError({
						command: "set-time",
					}),
				);
			const parsed = GameTimeSchema.safeParse(time);
			if (!parsed.success) return yield* Effect.fail(parsed.error);
			return [
				undefined,
				setRuntimeGameTimeFn({
					runtime,
					time: parsed.data,
				}),
			] as const;
		}),
	);
});
