import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { readItemOutcomePositionIssuesFn } from "./readItemOutcomePositionIssuesFn";

/** Build admission reports the same target bounds as Editor and repository writes. */
export const validateOutcomePositionsFn = ({
	config,
	provenance,
}: {
	readonly config: GameConfig;
	readonly provenance: GameSourceProvenance;
}): GameDiagnosticsSchema.Type =>
	[
		...config.itemById,
	].flatMap(([itemUid, item]) =>
		readItemOutcomePositionIssuesFn(item, config).map(({ path, message }) => ({
			code: DiagnosticCodeEnumSchema.enum.OutcomePositionInvalid,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"items",
				itemUid,
				...path,
			],
			message,
			source: provenance.itemSourceById.get(itemUid),
		})),
	);
