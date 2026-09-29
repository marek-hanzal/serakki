import { TargetEffectSchema } from "~/item-merge/schema/TargetEffectSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { InvalidMergeReasonEnumSchema } from "~/game-config-diagnostic/schema/InvalidMergeReasonEnumSchema";
import { SourceActionSchema } from "~/item-merge/schema/SourceActionSchema";

export namespace validateMergeViabilityFn {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/** Rejects merge rules that spend units from an item without units. */
export const validateMergeViabilityFn = ({
	config,
	provenance,
}: validateMergeViabilityFn.Props) => {
	const diagnostics: GameDiagnosticsSchema.Type = [];

	for (const [ownerItemUid, owner] of config.itemById) {
		for (const [mergeIndex, merge] of (owner.merge ?? []).entries()) {
			if (merge.action === SourceActionSchema.enum.Spend && owner.units === undefined) {
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.MergeInvalid,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: [
						"items",
						ownerItemUid,
						"merge",
						mergeIndex,
						"action",
					],
					source: provenance.itemSourceById.get(ownerItemUid),
					message: `Merge ${mergeIndex} of item ${ownerItemUid} spends a source unit, but the item has no units.`,
					ownerItemUid,
					mergeIndex,
					reason: InvalidMergeReasonEnumSchema.enum.SourceUnitsDisabled,
				});
			}
			const targetId = merge.action === "space" ? ownerItemUid : merge.target.itemUid;
			const exactTarget = config.itemById.get(targetId);
			if (
				merge.effect === TargetEffectSchema.enum.Spend &&
				exactTarget !== undefined &&
				exactTarget.units === undefined
			) {
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.MergeInvalid,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: [
						"items",
						ownerItemUid,
						"merge",
						mergeIndex,
						"effect",
					],
					source: provenance.itemSourceById.get(ownerItemUid),
					message: `Merge ${mergeIndex} of item ${ownerItemUid} spends a target unit, but selected target ${targetId} has no units.`,
					ownerItemUid,
					mergeIndex,
					reason: InvalidMergeReasonEnumSchema.enum.TargetUnitsDisabled,
				});
			}
		}
	}

	return diagnostics;
};
