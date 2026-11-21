import { isMatching } from "ts-pattern";

import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { readOutcomeRollSourceFn } from "~studio/outcome/fn/readOutcomeRollSourceFn";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetSourceFn } from "~studio/outcome/fn/readOutcomeSetSourceFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";
import { readItemOutcomeEntriesFn } from "./readItemOutcomeEntriesFn";

export namespace validateLineContextsFn {
	export interface Props {
		readonly config: Pick<GameConfig, "itemById">;
		readonly provenance: Pick<GameSourceProvenance, "itemSourceById">;
	}
}

/**
 * An `interaction-target` Inventory owner exists only inside an Apply/Receive branch: Production
 * Lines and direct Intervals have no interaction target, and Target-branch Self already is it.
 */
export const validateLineContextsFn = ({
	config,
	provenance,
}: validateLineContextsFn.Props): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	for (const [itemUid, item] of config.itemById)
		for (const { outcome: plan, path, interaction } of readItemOutcomeEntriesFn({
			itemUid,
			item,
		})) {
			const requiresOrdinaryContext = interaction === undefined;
			if (!requiresOrdinaryContext && interaction.branch !== "receiver") continue;
			for (const [setIndex, set] of readOutcomeSetsFn(plan).entries())
				for (const [rollIndex, roll] of readOutcomeRollsFn(set).entries())
					for (const [outcomeIndex, outcome] of roll.outcome.entries()) {
						if (
							!isMatching(
								{
									type: "item",
									destination: {
										type: "inventory",
										owner: "interaction-target",
									},
								},
								outcome,
							)
						)
							continue;
						if (!requiresOrdinaryContext && outcome.subject !== "self") continue;
						diagnostics.push({
							code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
							issueCode: "invalid-line-context",
							severity: DiagnosticSeverityEnumSchema.enum.Error,
							source: provenance.itemSourceById.get(itemUid),
							path: [
								...path,
								...readOutcomeSetSourceFn(plan, setIndex),
								...readOutcomeRollSourceFn(set, rollIndex),
								"outcome",
								outcomeIndex,
								"destination",
								"owner",
							],
							message: requiresOrdinaryContext
								? "Inventory owner interaction-target requires an Apply/Receive action with an exact interaction target."
								: "Drop Self into its own Inventory is invalid: Target-branch Self is already the interaction-target owner.",
						});
					}
		}
	return diagnostics;
};
