import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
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
