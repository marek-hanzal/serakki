import type { GameConfig } from "~/game-config/type/GameConfig";
import { match, P } from "ts-pattern";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";

export namespace readDeleteBlockersFn {
	export interface Blocker {
		readonly message: string;
		readonly path: ReadonlyArray<string | number>;
	}

	export interface Props {
		readonly config: GameConfig;
		readonly itemUid: number;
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
	return diagnostics.flatMap((diagnostic): ReadonlyArray<readDeleteBlockersFn.Blocker> => {
		const reference = match(diagnostic)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: itemUid,
				},
				(diagnostic) => diagnostic,
			)
			.with(
				{
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Group,
					referenceId: P.select("group"),
				},
				({ group }, diagnostic) => (groups.has(group) ? diagnostic : undefined),
			)
			.otherwise(() => undefined);
		if (reference === undefined) return [];
		return [
			{
				message: reference.message.replace(`missing item ${itemUid}`, "this item"),
				path: reference.path,
			},
		];
	});
};
