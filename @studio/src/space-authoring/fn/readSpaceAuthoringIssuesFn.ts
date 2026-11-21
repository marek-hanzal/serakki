import type { z } from "zod";
import { compileSpaceTopologyFn } from "~/space/fn/compileSpaceTopologyFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { isMatching, P } from "ts-pattern";

/** One Space Save validates its own references and identities while unfinished peers remain editable. */
export const readSpaceAuthoringIssuesFn = (
	space: z.infer<typeof SpaceSchema>,
	config: GameConfig,
): StudioFormValidationIssue[] => {
	const existingIndex = config.spaces.findIndex(({ uid }) => uid === space.uid);
	const index = existingIndex === -1 ? config.spaces.length : existingIndex;
	const preparedSpace = {
		...space,
		topology: compileSpaceTopologyFn(space),
	};
	const candidate = {
		...config,
		spaces:
			existingIndex === -1
				? [
						...config.spaces,
						preparedSpace,
					]
				: config.spaces.map((entry) => (entry.uid === space.uid ? preparedSpace : entry)),
	};
	const provenance = {
		itemSourceById: new Map<number, string>(),
	};
	const issues: StudioFormValidationIssue[] = [];
	for (const diagnostic of validateConfigReferencesFn({
		config: candidate,
		provenance,
	})) {
		if (diagnostic.severity !== "error") continue;
		const { path } = diagnostic;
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
	return issues;
};
