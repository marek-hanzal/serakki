import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import type { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import { Effect, Option } from "effect";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { ProductionLineNotFoundError } from "~/production/error/ProductionLineNotFoundError";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace createJobRunnableSnapshotFx {
	export interface Result {
		readonly resolveRunnableFx: (props: {
			readonly job: JobSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) => Effect.Effect<
			boolean,
			| ConditionEvaluationError
			| ItemNotFoundError
			| ProductionLineNotFoundError
			| SpaceNotFoundError,
			GameConfigFx
		>;
	}
}

/** Lazily shares structural lookups for one exact Runtime; live rules are never cached. */
export const createJobRunnableSnapshotFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
) {
	const sharedIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const index = sharedIndex ?? (yield* createRuntimeItemIndexFx());
	let prepared = false;
	return {
		resolveRunnableFx: Effect.fnUntraced(function* ({
			job,
			runtime: candidate,
		}: {
			readonly job: JobSchema.Type;
			readonly runtime: RuntimeSchema.Type;
		}) {
			if (candidate !== runtime)
				return yield* Effect.die(
					new Error("Job runnable snapshot does not match Runtime."),
				);
			if (!prepared) {
				index.readPopulationFn(runtime.items);
				prepared = true;
			}
			const { owner, line } = yield* readBoardItemLineFx({
				ownerItemId: job.ownerItemId,
				productionUid: job.productionUid,
				runtime,
			}).pipe(Effect.provideService(RuntimeItemIndexFx, index));
			if (line.available === undefined) return true;
			const gate = yield* evaluateConditionGateFx({
				definitions: owner.item,
				conditionUid: line.available,
				explain: false,
				origin: owner.location,
				subject: owner,
				subjectItemId: owner.id,
				runtime,
			});
			return gate.active;
		}),
	} satisfies createJobRunnableSnapshotFx.Result;
});
