import type { GraphOperation } from "~studio/graph/type/GraphOperation";
import { match, P } from "ts-pattern";

/** Direct Outcome plans live at their own operation paths. */
export const readGraphOperationOutcomeFn = (operation: GraphOperation) =>
	match(operation)
		.with(
			{
				kind: "line",
			},
			({ data }) => data.outcome,
		)
		.with(
			{
				kind: P.union("interval", "interaction-branch"),
				data: {
					type: P.union("sequence", "roll", "roll-set"),
				},
			},
			({ data }) => data,
		)
		.otherwise(() => undefined);
