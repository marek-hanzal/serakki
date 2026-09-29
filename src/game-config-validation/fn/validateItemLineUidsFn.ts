import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import { readItemLineEntriesFn } from "./readItemLineEntriesFn";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readItemDefaultLineConflictsFn } from "./readItemDefaultLineConflictsFn";

export namespace validateItemLineUidsFn {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/** Line UIDs are project-wide identities; the authored Default remains owner-local. */
export const validateItemLineUidsFn = ({ config, provenance }: validateItemLineUidsFn.Props) => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	const firstByUid = new Map<IdSchema.Type, DiagnosticPathSchema.Type>();
	for (const [ownerItemUid, item] of config.itemById) {
		const defaultConflicts = new Map(
			readItemDefaultLineConflictsFn(ownerItemUid, item).map((conflict) => [
				conflict.path[3],
				conflict,
			]),
		);
		const entries = readItemLineEntriesFn({
			itemUid: ownerItemUid,
			item,
		});
		for (const [index, entry] of entries.entries()) {
			const lineUidPath = [
				...entry.path,
				"uid",
			] satisfies DiagnosticPathSchema.Type;
			const conflict = defaultConflicts.get(index);
			if (conflict !== undefined)
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.LineMultipleSelections,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					...conflict,
					source: provenance.itemSourceById.get(ownerItemUid),
					selection: "default",
					ownerItemUid,
				});
			const previousPath = firstByUid.get(entry.line.uid);
			if (previousPath !== undefined) {
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.LineDuplicateUid,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: lineUidPath,
					source: provenance.itemSourceById.get(ownerItemUid),
					message: `Line UID ${entry.line.uid} is duplicated at ${JSON.stringify(previousPath)} and ${JSON.stringify(lineUidPath)}. Line UIDs must be unique across the project.`,
					ownerItemUid,
					lineUid: entry.line.uid,
					paths: [
						previousPath,
						lineUidPath,
					],
				});
				continue;
			}
			firstByUid.set(entry.line.uid, lineUidPath);
		}
	}
	return diagnostics;
};
