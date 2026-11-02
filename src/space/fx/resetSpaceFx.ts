import { Effect } from "effect";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Replaces an explicit Space, or the currently viewed board, in one serialized commit. */
export const resetSpaceFx = Effect.fn("resetSpaceFx")(function* ({
	spaceUid,
	space,
}: {
	readonly spaceUid: IdSchema.Type;
	readonly space?: string;
}) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const targetSpace = space ?? runtime.currentSpace;
			const result = yield* resetSpaceRuntimeFx({
				runtime,
				space: targetSpace,
				spaceUid,
			});
			return [
				result.runtime,
				result.runtime,
				[
					{
						type: "space:rebuilt",
						effect: {
							type: "space-reset",
							space: targetSpace,
							spaceUid,
							removed: result.removed,
							evacuation: result.evacuation,
						},
					},
				] as const,
			] as const;
		}),
	);
});
