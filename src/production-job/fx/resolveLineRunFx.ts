import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { createLineAdmissionSnapshotFx } from "~/production-job/fx/createLineAdmissionSnapshotFx";
import type { LineRun } from "~/production-job/type/LineRun";
import { readBoardItemLineFx } from "~/production-job/fx/readBoardItemLineFx";
import { evaluateProductionLineFx } from "~/production/fx/evaluateProductionLineFx";

export namespace resolveLineRunFx {
	export interface Props {
		readonly productionUid: IdSchema.Type;
		readonly ownerItemId: IdSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		/** Outer Outcome facts stay pinned while input admission reads the current draft. */
		readonly conditionRuntime?: RuntimeSchema.Type;
		readonly conditionContextRuntime?: RuntimeSchema.Type;
		readonly conditionOrigin?: BoardLocationSchema.Type;
		readonly conditionSubject?: RuntimeItemSchema.Type;
		readonly snapshot?: createLineAdmissionSnapshotFx.Result;
		readonly explain?: boolean;
	}
}

/** Production composes shared Line requirements with its captured work time. */
export const resolveLineRunFx = Effect.fnUntraced(function* ({
	productionUid,
	ownerItemId,
	runtime,
	snapshot,
	conditionRuntime,
	conditionContextRuntime,
	conditionOrigin,
	conditionSubject,
	explain,
}: resolveLineRunFx.Props) {
	const { owner, line } = yield* snapshot === undefined
		? readBoardItemLineFx({
				ownerItemId,
				productionUid,
				runtime,
			})
		: snapshot.readLineFx({
				ownerItemId,
				productionUid,
				runtime,
			});
	const evaluationSubject =
		conditionSubject ??
		(conditionRuntime === undefined || conditionRuntime === runtime ? owner : undefined);
	const compiled = yield* evaluateProductionLineFx({
		conditionOrigin,
		subject: evaluationSubject,
		conditionRuntime,
		conditionContextRuntime,
		definitions: owner.item,
		line,
		explain,
		ownerItemId,
		origin: owner.location,
		runtime,
	});
	const runtimeMs = line.runtimeMs;
	const plan =
		compiled.plan === undefined || !isItemAvailableFn(owner)
			? undefined
			: {
					ownerItemId,
					productionUid,
					runtimeMs,
					input: compiled.plan.input,
				};
	return {
		ownerItemId,
		productionUid,
		available:
			isItemAvailableFn(owner) && compiled.availability.active && compiled.runWhile.active,
		availability: compiled.availability,
		runWhile: compiled.runWhile,
		runtimeMs,
		input: compiled.input,
		ready: plan !== undefined,
		plan,
	} satisfies LineRun.Resolution;
});
