import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readItemLineEntriesFn } from "./readItemLineEntriesFn";
import { readItemDefaultProductionConflictsFn } from "./readItemDefaultProductionConflictsFn";
import { readMissingDefaultProductionDiagnosticsFn } from "~/game-config-diagnostic/fn/readMissingDefaultProductionDiagnosticsFn";

export namespace validateItemLineUidsFn {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/** Definitions and their Production uses have independent project-wide identities. */
export const validateItemLineUidsFn = ({ config, provenance }: validateItemLineUidsFn.Props) => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	const firstLineByUid = new Map<IdSchema.Type, DiagnosticPathSchema.Type>();
	const firstProductionByUid = new Map<IdSchema.Type, DiagnosticPathSchema.Type>();
	for (const [ownerItemUid, item] of config.itemById) {
		const source = provenance.itemSourceById.get(ownerItemUid);
		diagnostics.push(...readMissingDefaultProductionDiagnosticsFn(ownerItemUid, item, source));
		for (const conflict of readItemDefaultProductionConflictsFn(ownerItemUid, item)) {
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ProductionMultipleSelections,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				...conflict,
				source,
				selection: "default",
				ownerItemUid,
			});
		}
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
		for (const [index, production] of (item.production?.lines ?? []).entries()) {
			const path = [
				"items",
				ownerItemUid,
				"production",
				"lines",
				index,
				"uid",
			] satisfies DiagnosticPathSchema.Type;
			const previous = firstProductionByUid.get(production.uid);
			if (previous === undefined) {
				firstProductionByUid.set(production.uid, path);
				continue;
			}
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ProductionDuplicateUid,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path,
				source,
				ownerItemUid,
				productionUid: production.uid,
				message: `Production UID ${production.uid} is duplicated across the project.`,
				paths: [
					previous,
					path,
				],
			});
		}
	}
	for (const [spaceIndex, space] of config.spaces.entries())
		for (const { line, path: bodyPath } of readSpaceLineEntriesFn(space)) {
			const path = [
				"spaces",
				spaceIndex,
				...bodyPath,
				"uid",
			] satisfies DiagnosticPathSchema.Type;
			const previous = firstLineByUid.get(line.uid);
			if (previous === undefined) {
				firstLineByUid.set(line.uid, path);
				continue;
			}
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.LineDuplicateUid,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path,
				source: provenance.spaces,
				ownerSpaceUid: space.uid,
				lineUid: line.uid,
				message: `Line UID ${line.uid} is duplicated across the project.`,
				paths: [
					previous,
					path,
				],
			});
		}
	return diagnostics;
};
