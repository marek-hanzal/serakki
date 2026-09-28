import { Effect } from "effect";
import { applyBoardTemplateRuntimeFx } from "~/board-template/fx/applyBoardTemplateRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Replaces an explicit Space, or the currently viewed board, in one serialized commit. */
export const applyBoardTemplateFx = Effect.fn("applyBoardTemplateFx")(function* ({
	templateUid,
	space,
}: {
	readonly templateUid: IdSchema.Type;
	readonly space?: number;
}) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const targetSpace = space ?? runtime.currentSpace;
			const result = yield* applyBoardTemplateRuntimeFx({
				runtime,
				space: targetSpace,
				templateUid,
			});
			return [
				result.runtime,
				result.runtime,
				[
					{
						type: "template:applied",
						effect: {
							type: "template",
							space: targetSpace,
							templateUid,
							removed: result.removed,
						},
					},
				] as const,
			] as const;
		}),
	);
});
