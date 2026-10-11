import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemOutcomeEntriesFn } from "./readItemOutcomeEntriesFn";

export namespace readItemOutcomePositionIssuesFn {
	export interface Issue {
		readonly path: Array<string | number>;
		readonly message: string;
	}
}

/** Authoring checks initial target dimensions; runtime placement may use a later Template. */
export const readItemOutcomePositionIssuesFn = (
	item: ItemSchema.Type,
	config: GameConfig,
): readItemOutcomePositionIssuesFn.Issue[] => {
	const issues: readItemOutcomePositionIssuesFn.Issue[] = [];
	for (const entry of readItemOutcomeEntriesFn({
		itemUid: item.uid,
		item,
	}))
		for (const [setIndex, set] of entry.outcome.entries())
			for (const [rollIndex, roll] of set.roll.entries())
				for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
					if (
						outcome.type !== "item" ||
						outcome.position === undefined ||
						outcome.space === undefined
					)
						continue;
					const assignment = config.start.spaces.find(
						({ space }) => space === outcome.space,
					);
					const template = config.templates?.find(
						({ uid }) => uid === assignment?.templateUid,
					);
					const size = template ?? config.meta.board;
					const path = [
						...entry.path.slice(2),
						setIndex,
						"roll",
						rollIndex,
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
							message: `Target ${axis.toUpperCase()} must be below ${limit} in Space ${outcome.space} (${size.width} × ${size.height}, zero-based coordinates).`,
						});
					}
				}
	return issues;
};
