import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readProductionLineFn } from "~/production/fn/readProductionLineFn";

/** Only Production accepts queued work; timers own their separate reactions. */
export const isLineAdmissionOpenFn = ({
	owner,
	productionUid,
}: {
	readonly owner: RuntimeItemSchema.Type;
	readonly productionUid: IdSchema.Type;
}): boolean =>
	readProductionLineFn({
		item: owner.item,
		productionUid,
	}) !== undefined;
