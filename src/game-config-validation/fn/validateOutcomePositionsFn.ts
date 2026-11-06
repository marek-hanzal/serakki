import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { readItemLineEntriesFn } from "./readItemLineEntriesFn";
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
		].flatMap(([itemUid, item]) =>
			readItemLineEntriesFn({
				itemUid,
				item,
			}).map((entry) => ({
				...entry,
				source: provenance.itemSourceById.get(itemUid),
			})),
		),
		...config.spaces.flatMap((space, index) =>
			readSpaceLineEntriesFn(space).map(({ line, path }) => ({
				line,
				path: [
					"spaces",
					index,
					...path,
				],
				source: provenance.spaces,
			})),
		),
	].flatMap((entry) =>
		readLineOutcomePositionIssuesFn({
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
