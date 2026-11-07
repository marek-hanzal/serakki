import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

export namespace startLineFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
	}
}

/** Starts one complete recipe now, or rejects without saved future intent. */
export const startLineFx = Effect.fnUntraced(function* (props: startLineFx.Props) {
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const started = yield* startLineRuntimeFx({
				...props,
				runtime,
			});
			return [
				started.job,
				started.runtime,
				started.facts,
			] as const;
		}),
	);
});
