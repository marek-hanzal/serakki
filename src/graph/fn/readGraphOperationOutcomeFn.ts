import type { GraphOperation } from "~/graph/type/GraphOperation";

/** A Lifetime sequence is already the Outcome plan at its own operation path. */
export const readGraphOperationOutcomeFn = (operation: GraphOperation) => {
	if (operation.kind === "line") return operation.data.outcome;
	if (operation.kind === "lifetime" && operation.data.type === "sequence") return operation.data;
	return undefined;
};
