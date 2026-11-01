import { Effect } from "effect";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { readSpaceExecutionContextIssuesFn } from "~/space/fn/readSpaceExecutionContextIssuesFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Reject an invalid consumer before it can turn a context violation into ordinary unavailability. */
export const assertSpaceExecutionContextFx = Effect.fn("assertSpaceExecutionContextFx")(function* ({
	definition,
	space,
}: {
	readonly definition: readSpaceExecutionContextIssuesFn.Props & {
		readonly uid: IdSchema.Type;
	};
	readonly space: string;
}) {
	const issues = readSpaceExecutionContextIssuesFn(definition);
	if (issues.length > 0)
		return yield* new RuntimeInvalidError({
			result: {
				issues: issues.map((issue) => ({
					type: "space:execution" as const,
					space,
					spaceUid: definition.uid,
					reason: issue.reason,
					definitionPath: issue.path,
					message: issue.message,
				})),
			},
		});
});
