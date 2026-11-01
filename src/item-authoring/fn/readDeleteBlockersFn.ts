import type { GameConfig } from "~/game-config/type/GameConfig";
import { isMatching, P } from "ts-pattern";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";

export namespace readDeleteBlockersFn {
	export interface Blocker {
		readonly message: string;
		readonly path: ReadonlyArray<string | number>;
		readonly forceDeletable: boolean;
	}

	export interface Props {
		readonly config: GameConfig;
		readonly itemUid: string;
	}
}

/** Finds references that would become invalid if one item disappeared. */
export const readDeleteBlockersFn = ({
	config,
	itemUid,
}: readDeleteBlockersFn.Props): ReadonlyArray<readDeleteBlockersFn.Blocker> => {
	const groups = new Set(config.itemById.get(itemUid)?.groups ?? []);
	const itemById = new Map(config.itemById);
	itemById.delete(itemUid);
	const diagnostics = validateConfigReferencesFn({
		config: {
			...config,
			itemById,
		},
		provenance: {
			itemSourceById: new Map(),
		},
	});
	return diagnostics.flatMap(
		(diagnostic): ReadonlyArray<readDeleteBlockersFn.Blocker> =>
			diagnostic.code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference &&
			((diagnostic.reference === DiagnosticRecordEntityEnumSchema.enum.Item &&
				diagnostic.referenceId === itemUid) ||
				(diagnostic.reference === DiagnosticRecordEntityEnumSchema.enum.Group &&
					groups.has(diagnostic.referenceId)))
				? [
						{
							message: diagnostic.message.replace(
								`missing item ${itemUid}`,
								"this item",
							),
							path: diagnostic.path,
							forceDeletable:
								diagnostic.reference !==
									DiagnosticRecordEntityEnumSchema.enum.Group &&
								!isMatching(
									[
										"items",
										P.string,
										"ruleSets",
										...P.array(),
									],
									diagnostic.path,
								) &&
								!isMatching(
									[
										"target",
										"query",
										"selector",
										"itemUid",
									],
									diagnostic.path.slice(-4),
								),
						},
					]
				: [],
	);
};
