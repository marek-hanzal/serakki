import { Effect } from "effect";

import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { validateConfigReferencesFn } from "../fn/validateConfigReferencesFn";
import { validateItemLineUidsFn } from "../fn/validateItemLineUidsFn";
import { validateItemReachabilityFn } from "../fn/validateItemReachabilityFn";
import { validateLineContextsFn } from "../fn/validateLineContextsFn";
import { validateOutcomePositionsFn } from "../fn/validateOutcomePositionsFn";
import { validateStartStateFx } from "./validateStartStateFx";

const validateCanonicalIdsFn = ({
	config,
	provenance,
}: {
	readonly config: GameConfig;
	readonly provenance: GameSourceProvenance;
}) => {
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

export namespace validatePreparedGameConfigFx {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/** Runs every semantic rule on one caller-owned prepared snapshot. */
export const validatePreparedGameConfigFx = Effect.fn("validatePreparedGameConfigFx")(function* ({
	config,
	provenance,
}: validatePreparedGameConfigFx.Props) {
	const diagnostics = [
		validateCanonicalIdsFn({
			config,
			provenance,
		}),
		validateConfigReferencesFn({
			config,
			provenance,
		}),
		validateLineContextsFn({
			config,
			provenance,
		}),
		validateOutcomePositionsFn({
			config,
			provenance,
		}),
		validateItemLineUidsFn({
			config,
			provenance,
		}),
		validateItemReachabilityFn({
			config,
			provenance,
		}),
		yield* validateStartStateFx({
			config,
			provenance,
		}),
	];

	return diagnostics.flat();
});
