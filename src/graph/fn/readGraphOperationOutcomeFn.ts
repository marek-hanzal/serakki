import type { GraphOperation } from "~/graph/type/GraphOperation";
import { match, P } from "ts-pattern";

/** Direct sequences are Outcome plans at their own operation paths. */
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
				kind: P.union("interval", "lifetime", "interaction-branch", "reaction"),
				data: {
					type: "sequence",
				},
			},
			({ data }) => data,
		)
		.otherwise(() => undefined);
