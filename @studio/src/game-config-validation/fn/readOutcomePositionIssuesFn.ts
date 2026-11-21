import type { z } from "zod";
import { readOutcomeRollSourceFn } from "~studio/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~studio/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";
import { isMatching } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

export namespace readOutcomePositionIssuesFn {
	export interface Issue {
		readonly path: Array<string | number>;
		readonly message: string;
	}
}

/** Authoring checks initial target dimensions; runtime placement may use a later Space. */
export const readOutcomePositionIssuesFn = ({
	outcome: plan,
	path,
	config,
}: {
	readonly outcome: z.infer<typeof OutcomePlanSchema>;
	readonly path: readonly (string | number)[];
	readonly config: GameConfig;
}): readOutcomePositionIssuesFn.Issue[] => {
	const issues: readOutcomePositionIssuesFn.Issue[] = [];
	for (const [setIndex, set] of readOutcomeSetsFn(plan).entries())
		for (const [rollIndex, roll] of readOutcomeRollsFn(set).entries())
			for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
				if (
					!isMatching(
						{
							type: "item",
							subject: "item",
							target: {
								type: "position",
							},
						},
						outcome,
					)
				)
					continue;
				const destinationUid = outcome.target.spaceUid;
				const size = config.spaces.find(({ uid }) => uid === destinationUid);
				if (size === undefined) continue;
				const outcomePath = [
					...path,
					...readOutcomeSetSourceFn(plan, setIndex),
					...readOutcomeRollSourceFn(set, rollIndex),
					"outcome",
					outcomeIndex,
					"target",
				];
				for (const [axis, limit] of [
					[
						"x",
						size.width,
					],
					[
						"y",
						size.height,
					],
				] as const) {
					if (outcome.target[axis] < limit) continue;
					issues.push({
						path: [
							...outcomePath,
							axis,
						],
						message: `Target ${axis.toUpperCase()} must be below ${limit} in Space ${destinationUid} (${size.width} × ${size.height}, zero-based coordinates).`,
					});
				}
			}
	return issues;
};
