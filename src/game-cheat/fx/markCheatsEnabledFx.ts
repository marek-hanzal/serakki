import { CheatModeFx } from "~/game-runtime/context/CheatModeFx";
import { Effect } from "effect";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

/** Records first enablement without owning the active host permission. */
export const markCheatsEnabledFx = Effect.fnUntraced(function* () {
	yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const enabled = yield* yield* CheatModeFx;
			return [
				undefined,
				!enabled || runtime.cheats.everEnabled
					? runtime
					: {
							...runtime,
							cheats: {
								...runtime.cheats,
								everEnabled: true,
							},
						},
			] as const;
		}),
	);
});
