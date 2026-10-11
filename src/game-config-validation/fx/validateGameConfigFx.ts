import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";

import type { GameSourceProvenanceSchema } from "~/game-config-source/schema/GameSourceProvenanceSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { validateConfigReferencesFn } from "../fn/validateConfigReferencesFn";
import { validateInputAcceptanceCyclesFn } from "../fn/validateInputAcceptanceCyclesFn";
import { validateInputUnitsFn } from "../fn/validateInputUnitsFn";
import { validateItemLineUidsFn } from "../fn/validateItemLineUidsFn";
import { validateUnitRenewalFn } from "../fn/validateUnitRenewalFn";
import { validateMergeViabilityFn } from "../fn/validateMergeViabilityFn";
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
				key,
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

export namespace validateGameConfigFx {
	export interface Props {
		config: GameConfigSchema.Type;
		provenance: GameSourceProvenanceSchema.Type;
	}
}

/** Runs every semantic rule owned by the completed-game validation boundary. */
export const validateGameConfigFx = Effect.fn("validateGameConfigFx")(function* ({
	config: canonicalConfig,
	provenance: canonicalProvenance,
}: validateGameConfigFx.Props) {
	const config = prepareGameConfigFn(canonicalConfig);
	const provenance = prepareGameSourceProvenanceFn(canonicalProvenance);
	const diagnostics = [
		validateCanonicalIdsFn({
			config,
			provenance,
		}),
		validateConfigReferencesFn({
			config,
			provenance,
		}),
		validateOutcomePositionsFn({
			config,
			provenance,
		}),
		validateInputAcceptanceCyclesFn({
			config,
			provenance,
		}),
		validateItemLineUidsFn({
			config,
			provenance,
		}),
		validateInputUnitsFn({
			config,
			provenance,
		}),
		validateMergeViabilityFn({
			config,
			provenance,
		}),
		validateUnitRenewalFn({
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
