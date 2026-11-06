import { readSpaceOutcomeEntriesFn } from "~/space/fn/readSpaceOutcomeEntriesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { readItemOutcomeEntriesFn } from "./readItemOutcomeEntriesFn";
import { readOutcomePositionIssuesFn } from "./readOutcomePositionIssuesFn";

/** Build admission reports the same target bounds as Studio and repository writes. */
export const validateOutcomePositionsFn = ({
	config,
	provenance,
}: {
	readonly config: GameConfig;
	readonly provenance: GameSourceProvenance;
}): GameDiagnosticsSchema.Type =>
	[
		...[
			...config.itemById,
		].flatMap(([itemUid, item]) =>
			readItemOutcomeEntriesFn({
				itemUid,
				item,
			}).map((entry) => ({
				...entry,
				source: provenance.itemSourceById.get(itemUid),
			})),
		),
		...config.spaces.flatMap((space, index) =>
			readSpaceOutcomeEntriesFn(space).map(({ outcome, path }) => ({
				outcome,
				path: [
					"spaces",
					index,
					...path,
				],
				source: provenance.spaces,
			})),
		),
	].flatMap((entry) =>
		readOutcomePositionIssuesFn({
			...entry,
			config,
		}).map(({ path, message }) => ({
			code: DiagnosticCodeEnumSchema.enum.OutcomePositionInvalid,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path,
			message,
			source: entry.source,
		})),
	);
