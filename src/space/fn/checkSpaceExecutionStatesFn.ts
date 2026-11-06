import { readScheduleStateIssueFn } from "~/item-schedule/fn/readScheduleStateIssueFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readReactionStateIssuesFn } from "~/reaction/fn/readReactionStateIssuesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { SpaceExecutionIssueSchema } from "~/space/schema/SpaceExecutionIssueSchema";
import { SpaceExecutionStateSchema } from "~/space/schema/SpaceExecutionStateSchema";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { readSpaceExecutionOriginFn } from "~/space/fn/readSpaceExecutionOriginFn";
import { readSpaceExecutionContextIssuesFn } from "~/space/fn/readSpaceExecutionContextIssuesFn";
import type { SpaceExecutionChecksFx } from "~/space/context/SpaceExecutionChecksFx";

/** Commit and hydration reject missing receipts; neither may re-arm a saved one-shot. */
export const checkSpaceExecutionStatesFn = ({
	runtime,
	config,
	spaces,
	checks,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly config: GameConfig;
	readonly spaces?: ReadonlySet<IdSchema.Type>;
	readonly checks?: SpaceExecutionChecksFx.Service;
}): SpaceExecutionIssueSchema.Type[] => {
	const issues: SpaceExecutionIssueSchema.Type[] = [];
	for (const space of new Set([
		...Object.keys(runtime.spaceUidByInstance),
		...Object.keys(runtime.spaceExecutionByInstance ?? {}),
	])) {
		if (spaces !== undefined && !spaces.has(space)) continue;
		const definition = config.spaces.find(
			({ uid }) => uid === runtime.spaceUidByInstance[space],
		);
		const state = runtime.spaceExecutionByInstance?.[space];
		if (definition !== undefined)
			for (const issue of checks?.get(definition) ??
				readSpaceExecutionContextIssuesFn(definition))
				issues.push({
					type: "space:execution",
					space,
					spaceUid: definition.uid,
					reason: issue.reason,
					definitionPath: [
						...issue.path,
					],
					message: issue.message,
				});
		const addFn = (reason: SpaceExecutionIssueSchema.Type["reason"], reactionUid?: string) =>
			issues.push({
				type: "space:execution",
				space,
				reason,
				reactionUid,
			});
		if (
			// biome-ignore lint/plugin/review-long-condition: A persisted execution belongs only to a known Space definition with at least one timer or Reaction.
			definition === undefined ||
			(definition.interval === undefined &&
				definition.lifetime === undefined &&
				!definition.reactions?.length)
		) {
			if (state !== undefined) addFn("unexpected-state");
			continue;
		}
		if (state === undefined) {
			addFn("missing-state");
			continue;
		}
		if (!SpaceExecutionStateSchema.safeParse(state).success) {
			addFn("invalid-state");
			continue;
		}
		// biome-ignore lint/plugin/review-if-heavy-block: Definition, receipt and origin checks report distinct diagnostics before schedule and Reaction validation.
		if (
			!isSpaceCellFn({
				geometry: definition,
				position: readSpaceExecutionOriginFn({
					definition,
					space,
				}).position,
			})
		)
			addFn("invalid-origin");
		const scheduleIssue = readScheduleStateIssueFn({
			interval: definition.interval,
			lifetime: definition.lifetime,
			state: state.schedule,
		});
		if (scheduleIssue !== undefined) addFn(scheduleIssue);
		for (const { reactionUid } of readReactionStateIssuesFn({
			definitions: definition.reactions ?? [],
			states: state.reactions,
			sequence: state.reactionSequence,
		}))
			addFn("invalid-reaction", reactionUid);
	}
	return issues;
};
