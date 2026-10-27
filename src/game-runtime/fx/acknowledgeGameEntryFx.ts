import { Effect } from "effect";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

/** Acknowledges this save once; repeated entry cannot create another Runtime publication. */
export const acknowledgeGameEntryFx = Effect.fn("acknowledgeGameEntryFx")(function* () {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.succeed([
			runtime.entrySeen !== true,
			runtime.entrySeen === true
				? runtime
				: {
						...runtime,
						entrySeen: true,
					},
		] as const),
	);
});
