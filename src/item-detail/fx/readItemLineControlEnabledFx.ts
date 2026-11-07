import { Effect } from "effect";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";

export namespace readItemLineControlEnabledFx {
	export interface Props {
		readonly ownerItemId: IdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly jobId?: IdSchema.Type;
	}
}

/** Rechecks live Line enablement after the Detail content has admitted a command. */
export const readItemLineControlEnabledFx = Effect.fnUntraced(function* ({
	ownerItemId,
	productionUid,
	jobId,
}: readItemLineControlEnabledFx.Props) {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	if (owner === undefined || owner.location.scope !== "board") return false;
	const job =
		jobId === undefined
			? undefined
			: runtime.jobs.find(
					(candidate) =>
						candidate.id === jobId &&
						candidate.ownerItemId === ownerItemId &&
						candidate.productionUid === productionUid,
				);
	if (jobId !== undefined && job === undefined) return false;
	const line = readProductionLineFn({
		item: owner.item,
		productionUid,
	});
	if (line === undefined) return false;
	return (yield* evaluateConditionGateFx({
		explain: false,
		definitions: owner.item,
		conditionUid: line.available,

		origin: owner.location,
		subjectItemId: owner.id,
		runtime,
	})).active;
});
