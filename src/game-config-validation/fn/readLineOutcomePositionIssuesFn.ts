import { readOutcomeRollSourceFn } from "~/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { isMatching, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { LineSchema } from "~/production-line/schema/LineSchema";

export namespace readLineOutcomePositionIssuesFn {
	export interface Issue {
		readonly path: Array<string | number>;
		readonly message: string;
	}
}

/** Authoring checks initial target dimensions; runtime placement may use a later Space. */
export const readLineOutcomePositionIssuesFn = (
	lines: readonly LineSchema.Type[],
	config: GameConfig,
): readLineOutcomePositionIssuesFn.Issue[] => {
	const issues: readLineOutcomePositionIssuesFn.Issue[] = [];
	for (const [lineIndex, line] of lines.entries())
		for (const [setIndex, set] of readOutcomeSetsFn(line.outcome).entries())
			for (const [rollIndex, roll] of readOutcomeRollsFn(set).entries())
				for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
					if (
						!isMatching(
							{
								type: "item",
								subject: "item",
								position: P.not(undefined),
								destination: P.not(undefined),
							},
							outcome,
						)
					)
						continue;
					const destinationUid = outcome.destination.spaceUid;
					const size = config.spaces.find(({ uid }) => uid === destinationUid);
					if (size === undefined) continue;
					const path = [
						"lines",
						lineIndex,
						"outcome",
						...readOutcomeSetSourceFn(line.outcome, setIndex),
						...readOutcomeRollSourceFn(set, rollIndex),
						"outcome",
						outcomeIndex,
						"position",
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
						if (outcome.position[axis] < limit) continue;
						issues.push({
							path: [
								...path,
								axis,
							],
							message: `Target ${axis.toUpperCase()} must be below ${limit} in Space ${destinationUid} (${size.width} × ${size.height}, zero-based coordinates).`,
						});
					}
				}
	return issues;
};
