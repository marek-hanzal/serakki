import { match, P } from "ts-pattern";
import type { GameDiagnosticSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticSchema";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/**
 * Removes every listed Atmosphere and phase (UIDs are project-unique) in one walker pass and groups
 * the references that would break by the UID they name; an absent UID has no blocker.
 */
export const readAtmosphereDeleteBlockersFn = (
	config: GameConfig,
	uids: ReadonlySet<IdSchema.Type>,
): ReadonlyMap<IdSchema.Type, readonly GameDiagnosticSchema.Type[]> => {
	const blockers = new Map<IdSchema.Type, GameDiagnosticSchema.Type[]>();
	if (uids.size === 0) return blockers;
	const diagnostics = validateConfigReferencesFn({
		config: {
			...config,
			atmospheres: config.atmospheres.flatMap((atmosphere) =>
				uids.has(atmosphere.uid)
					? []
					: [
							{
								...atmosphere,
								lighting: {
									...atmosphere.lighting,
									phases: atmosphere.lighting.phases.filter(
										({ uid }) => !uids.has(uid),
									),
								},
							},
						],
			),
		},
		provenance: {
			itemSourceById: new Map(),
		},
	});
	for (const diagnostic of diagnostics)
		match(diagnostic)
			.with(
				{
					code: "config:missing-reference",
					reference: P.union("atmosphere", "atmosphere-phase"),
				},
				(diagnostic) => {
					if (!uids.has(diagnostic.referenceId)) return;
					const group = blockers.get(diagnostic.referenceId) ?? [];
					group.push({
						...diagnostic,
						message: diagnostic.message.replace("references missing", "references"),
					});
					blockers.set(diagnostic.referenceId, group);
				},
			)
			.otherwise(() => undefined);
	return blockers;
};
