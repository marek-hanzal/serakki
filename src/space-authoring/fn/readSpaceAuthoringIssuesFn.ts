import { readSpaceOutcomeEntriesFn } from "~/space/fn/readSpaceOutcomeEntriesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { validateItemLineUidsFn } from "~/game-config-validation/fn/validateItemLineUidsFn";
import { readOutcomePositionIssuesFn } from "~/game-config-validation/fn/readOutcomePositionIssuesFn";
import { isMatching, match, P } from "ts-pattern";

/** One Space Save validates its own references and identities while unfinished peers remain editable. */
export const readSpaceAuthoringIssuesFn = (
	space: SpaceSchema.Type,
	config: GameConfig,
): StudioFormValidationIssue[] => {
	const existingIndex = config.spaces.findIndex(({ uid }) => uid === space.uid);
	const index = existingIndex === -1 ? config.spaces.length : existingIndex;
	const candidate = {
		...config,
		spaces:
			existingIndex === -1
				? [
						...config.spaces,
						space,
					]
				: config.spaces.map((entry) => (entry.uid === space.uid ? space : entry)),
	};
	const provenance = {
		itemSourceById: new Map<string, string>(),
	};
	const issues: StudioFormValidationIssue[] = [];
	for (const diagnostic of [
		...validateConfigReferencesFn({
			config: candidate,
			provenance,
		}),
		...validateItemLineUidsFn({
			config: candidate,
			provenance,
		}),
	]) {
		if (diagnostic.severity !== "error") continue;
		const path = match(diagnostic)
			.with(
				{
					code: "line:duplicate-uid",
					paths: P.select(),
				},
				(paths) =>
					paths.find(
						(path) =>
							isMatching(
								[
									"spaces",
									P.number,
									...P.array(P._),
								],
								path,
							) && path[1] === index,
					),
			)
			.otherwise(({ path }) => path);
		if (
			!isMatching(
				[
					"spaces",
					P.number,
					...P.array(P._),
				],
				path,
			) ||
			path[1] !== index
		)
			continue;
		issues.push({
			path: path.slice(2),
			message: diagnostic.message,
		});
	}
	for (const { outcome, path } of readSpaceOutcomeEntriesFn(space))
		issues.push(
			...readOutcomePositionIssuesFn({
				outcome,
				path,
				config: candidate,
			}),
		);
	return issues;
};
