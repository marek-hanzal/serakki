import { Effect, Option } from "effect";
import { SpaceExecutionChecksFx } from "~/space/context/SpaceExecutionChecksFx";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { readSpaceExecutionContextIssuesFn } from "~/space/fn/readSpaceExecutionContextIssuesFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Reject an invalid consumer before it can turn a context violation into ordinary unavailability. */
export const assertSpaceExecutionContextFx = Effect.fnUntraced(function* ({
	definition,
	space,
}: {
	readonly definition: readSpaceExecutionContextIssuesFn.Props & {
		readonly uid: IdSchema.Type;
	};
	readonly space: string;
}) {
	const checks = Option.getOrUndefined(yield* Effect.serviceOption(SpaceExecutionChecksFx));
	const issues = checks?.get(definition) ?? readSpaceExecutionContextIssuesFn(definition);
	if (issues.length > 0)
		return yield* new RuntimeInvalidError({
			result: {
				issues: issues.map((issue) => ({
					type: "space:execution" as const,
					space,
					spaceUid: definition.uid,
					reason: issue.reason,
					definitionPath: [
						...issue.path,
					],
					message: issue.message,
				})),
			},
		});
});
