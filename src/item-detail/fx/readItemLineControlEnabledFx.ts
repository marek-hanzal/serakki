import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import { Effect } from "effect";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";

export namespace readItemLineControlEnabledFx {
	export interface Props {
		readonly ownerItemId: RuntimeIdSchema.Type;
		readonly productionUid: IdSchema.Type;
		readonly jobId?: RuntimeIdSchema.Type;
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
	if (owner === undefined || !isItemAvailableFn(owner)) return false;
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
	const paid = runtime.jobs.some(
		(candidate) =>
			candidate.ownerItemId === ownerItemId && candidate.productionUid === productionUid,
	);
	for (const conditionUid of [
		paid ? undefined : line.available,
		line.runWhile,
	]) {
		const gate = yield* evaluateConditionGateFx({
			explain: false,
			definitions: owner.item,
			conditionUid,
			origin: owner.location,
			subjectItemId: owner.id,
			runtime,
		});
		if (!gate.active) return false;
	}
	return true;
});
