import { Effect } from "effect";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

/** Changes Simple mode only in this exact save. */
export const setSimpleModeFx = Effect.fn("setSimpleModeFx")(function* (simpleMode: boolean) {
	yield* modifyRuntimeFx((runtime) =>
		Effect.succeed([
			undefined,
			runtime.simpleMode === simpleMode
				? runtime
				: {
						...runtime,
						simpleMode,
					},
		] as const),
	);
});
