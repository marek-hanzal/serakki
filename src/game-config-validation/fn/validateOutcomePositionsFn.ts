import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { readLineOutcomePositionIssuesFn } from "./readLineOutcomePositionIssuesFn";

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
		].map(([itemUid, item]) => ({
			lines: item.lines,
			path: [
				"items",
				itemUid,
			],
			source: provenance.itemSourceById.get(itemUid),
		})),
		...config.spaces.map((space, index) => ({
			lines: space.lines,
			path: [
				"spaces",
				index,
			],
			source: provenance.spaces,
		})),
	].flatMap((owner) =>
		readLineOutcomePositionIssuesFn(owner.lines, config).map(({ path, message }) => ({
			code: DiagnosticCodeEnumSchema.enum.OutcomePositionInvalid,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				...owner.path,
				...path,
			],
			message,
			source: owner.source,
		})),
	);
