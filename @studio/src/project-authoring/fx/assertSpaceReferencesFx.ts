import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";

/** Edited Item owners and removed targets are checked; unrelated drafts remain editable. */
export const assertSpaceReferencesFx = Effect.fn("assertStudioSpaceReferencesFx")(function* (
	config: GameConfig,
	previous: GameConfig,
	operation: "upsert-item" | "replace-config",
) {
	const spaceUids = new Set(config.spaces.map(({ uid }) => uid));
	const removed = new Set(
		previous.spaces.map(({ uid }) => uid).filter((uid) => !spaceUids.has(uid)),
	);
	const changed = new Set(
		[
			...config.itemById,
		]
			.filter(([uid, item]) => !equalProjectValueFn(previous.itemById.get(uid), item))
			.map(([uid]) => uid),
	);
	if (changed.size === 0 && removed.size === 0) return;
	for (const issue of validateConfigReferencesFn({
		config,
		provenance: {
			itemSourceById: new Map(),
		},
	})) {
		const reference = match(issue)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Space,
					path: [
						"items",
						P.select("itemKey", P.string),
						...P.array(),
					],
				},
				({ itemKey }, { path, referenceId }) => ({
					itemUid: Number(itemKey),
					path,
					spaceUid: referenceId,
				}),
			)
			.otherwise(() => undefined);
		if (reference === undefined) continue;
		if (!changed.has(reference.itemUid) && !removed.has(reference.spaceUid)) continue;
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `Item ${reference.itemUid}, ${formatDiagnosticPathFn(reference.path)}: space ${reference.spaceUid} does not exist. Select an existing space.`,
			}),
		);
	}
});
