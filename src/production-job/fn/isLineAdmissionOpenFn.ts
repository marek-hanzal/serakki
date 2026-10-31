import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { isItemProductionAdmissionOpenFn } from "~/production-job/fn/isItemProductionAdmissionOpenFn";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";

/** Only Production accepts queued work; timers own their separate reactions. */
export const isLineAdmissionOpenFn = ({
	owner,
	executionUid,
}: {
	readonly owner: RuntimeItemSchema.Type;
	readonly executionUid: IdSchema.Type;
}): boolean =>
	readItemLineUseFn({
		item: owner.item,
		executionUid,
	})?.type === "production" && isItemProductionAdmissionOpenFn(owner);
