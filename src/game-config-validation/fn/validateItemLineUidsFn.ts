import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readItemLineEntriesFn } from "./readItemLineEntriesFn";
import { readItemDefaultProductionConflictsFn } from "./readItemDefaultProductionConflictsFn";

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
		if (!(item.production?.lines.some((line) => line.default) ?? false)) {
			for (const [purpose, required] of [
				[
					"ui",
					item.ui === "simple-production",
				],
				[
					"trigger",
					item.trigger === "default-production",
				],
			] as const) {
				if (!required) continue;
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.ItemMissingDefaultProduction,
					severity: DiagnosticSeverityEnumSchema.enum.Warning,
					ownerItemUid,
					purpose,
					path: [
						"items",
						ownerItemUid,
						purpose,
					],
					source,
					message:
						purpose === "ui"
							? "Simple Production UI has no authored Default Production. Choose a Default or another interface."
							: "Default Production trigger has no authored Default Production. Activation opens the selected Item interface instead.",
				});
			}
		}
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
	return diagnostics;
};
