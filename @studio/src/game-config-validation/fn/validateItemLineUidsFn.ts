import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { DiagnosticPathSchema } from "~studio/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readItemLineEntriesFn } from "~/production/fn/readItemLineEntriesFn";

export namespace validateItemLineUidsFn {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/** Every authored Line, including Production rows, owns one project-wide identity. */
export const validateItemLineUidsFn = ({ config, provenance }: validateItemLineUidsFn.Props) => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	const firstLineByUid = new Map<IdSchema.Type, DiagnosticPathSchema.Type>();
	for (const [ownerItemUid, item] of config.itemById) {
		const source = provenance.itemSourceById.get(ownerItemUid);
		for (const entry of readItemLineEntriesFn({
			itemUid: ownerItemUid,
			item,
		})) {
			const path = [
				...entry.path,
				"uid",
			] satisfies DiagnosticPathSchema.Type;
			const previous = firstLineByUid.get(entry.line.uid);
			if (previous === undefined) {
				firstLineByUid.set(entry.line.uid, path);
				continue;
			}
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.LineDuplicateUid,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path,
				source,
				ownerItemUid,
				lineUid: entry.line.uid,
				message: `Line UID ${entry.line.uid} is duplicated across the project.`,
				paths: [
					previous,
					path,
				],
			});
		}
	}

	return diagnostics;
};
