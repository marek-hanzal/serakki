import type { GraphOperation } from "~/graph/type/GraphOperation";
import { match, P } from "ts-pattern";

/** A direct timer sequence is the Outcome plan at its own operation path. */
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
				kind: P.union("interval", "lifetime"),
				data: {
					type: "sequence",
				},
			},
			({ data }) => data,
		)
		.otherwise(() => undefined);
