import { Effect } from "effect";

import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { validateConfigReferencesFn } from "../fn/validateConfigReferencesFn";
import { validateItemKeyUidsFn } from "../fn/validateItemKeyUidsFn";
import { validateItemLineUidsFn } from "../fn/validateItemLineUidsFn";
import { validateItemReachabilityFn } from "../fn/validateItemReachabilityFn";
import { validateLineContextsFn } from "../fn/validateLineContextsFn";
import { validateOutcomePositionsFn } from "../fn/validateOutcomePositionsFn";
import { validateStartStateFx } from "./validateStartStateFx";

const validateIntervalUidsFn = ({ config, provenance }: validatePreparedGameConfigFx.Props) => {
	const seen = new Set<number>();
	const duplicated = new Set<number>();
	for (const uid of readProjectOwnedUidsFn(config)) {
		if (seen.has(uid)) duplicated.add(uid);
		else seen.add(uid);
	}

	const diagnostics: GameDiagnosticsSchema.Type = [];
	for (const [itemUid, item] of config.itemById) {
		for (const [index, { uid }] of (item.interval ?? []).entries()) {
			if (!duplicated.has(uid)) continue;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				issueCode: "duplicate-interval-uid",
				path: [
					"items",
					String(itemUid),
					"interval",
					index,
					"uid",
				],
				source: provenance.itemSourceById.get(itemUid),
				message: `Interval UID ${uid} is already owned by another definition in this project.`,
			});
		}
	}
	return diagnostics;
};

export namespace validatePreparedGameConfigFx {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/** Validates the caller's prepared snapshot before the native start probe. */
export const validatePreparedGameConfigFx = Effect.fn("validatePreparedGameConfigFx")(function* ({
	config,
	provenance,
}: validatePreparedGameConfigFx.Props) {
	const intervalUids = validateIntervalUidsFn({
		config,
		provenance,
	});
	const diagnostics = [
		validateItemKeyUidsFn({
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
		intervalUids,
	];
	const start =
		intervalUids.length === 0
			? yield* validateStartStateFx({
					config,
					provenance,
				})
			: undefined;
	if (start !== undefined) {
		diagnostics.push(start.diagnostics);
		if (start.globalSpaceUids !== undefined)
			diagnostics.push(
				validateItemReachabilityFn({
					config,
					provenance,
					globalSpaceUids: start.globalSpaceUids,
				}),
			);
	}

	return diagnostics.flat();
});
