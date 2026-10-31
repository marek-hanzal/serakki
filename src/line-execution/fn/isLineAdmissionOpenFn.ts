import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { isItemProductionAdmissionOpenFn } from "~/line-execution/fn/isItemProductionAdmissionOpenFn";
import { LineTriggerEnumSchema } from "~/line-execution/schema/LineTriggerEnumSchema";
import { readItemTerminalStateFn } from "~/item-terminal/fn/readItemTerminalStateFn";
import { readItemLineExecutionFn } from "~/line-execution/fn/readItemLineExecutionFn";

/** A termination line admits intent only once its owner has ended. */
export const isLineAdmissionOpenFn = ({
	owner,
	executionUid,
	allowTerminalLine = true,
}: {
	readonly owner: RuntimeItemSchema.Type;
	readonly executionUid: IdSchema.Type;
	readonly allowTerminalLine?: boolean;
}): boolean => {
	if (owner.location.scope === "stack") return false;
	const line = readItemLineExecutionFn({
		item: owner.item,
		executionUid,
	});
	if (line === undefined) return false;
	if (line.trigger === LineTriggerEnumSchema.enum["item-termination"])
		return allowTerminalLine && readItemTerminalStateFn(owner) !== undefined;
	return isItemProductionAdmissionOpenFn(owner);
};
