import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

export namespace validateItemKeyUidsFn {
	export interface Props {
		readonly config: Pick<GameConfig, "itemById">;
		readonly provenance: Pick<GameSourceProvenance, "itemSourceById">;
	}
}

/** An Item record key is its immutable UID; a differing embedded UID is an identity error. */
export const validateItemKeyUidsFn = ({
	config,
	provenance,
}: validateItemKeyUidsFn.Props): GameDiagnosticsSchema.Type => {
	const diagnostics: GameDiagnosticsSchema.Type = [];
	for (const [key, item] of config.itemById) {
		if (item.uid === key) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ConfigKeyUidMismatch,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"items",
				String(key),
				"uid",
			],
			source: provenance.itemSourceById.get(key),
			message: `Item record key ${key} differs from embedded UID ${item.uid}.`,
			entity: DiagnosticRecordEntityEnumSchema.enum.Item,
			key,
			uid: item.uid,
		});
	}
	return diagnostics;
};
