import type { GameConfig } from "~/game-config/type/GameConfig";
import { match, P } from "ts-pattern";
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
		// A missing index 2 also denotes a non-Board Space use; retain indexed access on short paths.
		const spacePath: Readonly<Record<number, string | number | undefined>> = reference.path;
		return [
			{
				message: reference.message.replace(`missing item ${itemUid}`, "this item"),
				path: reference.path,
				forceDeletable: match({
					reference: reference.reference,
					path: reference.path,
					spacePath,
					queryDropTarget: reference.path.slice(-4),
					dropTarget: reference.path.slice(-3),
				})
					.with(
						{
							path: [
								...P.array(),
								"target",
								"itemUid",
							],
						},
						{
							path: [
								"items",
								P.string,
								P.union("interval", "lifetime"),
								"outcome",
								P.number,
								...P.array(),
							],
						},
						() => false,
					)
					.with(
						{
							dropTarget: [
								"target",
								"selector",
								"itemUid",
							],
						},
						{
							spacePath: {
								0: "spaces",
								2: P.optional(P.not("board")),
							},
						},
						{
							reference: DiagnosticRecordEntityEnumSchema.enum.Group,
						},
						{
							path: [
								"items",
								P.string,
								"conditions",
								P.number,
								"root",
								...P.array(),
							],
						},
						{
							queryDropTarget: [
								"target",
								"query",
								"selector",
								"itemUid",
							],
						},
						() => false,
					)
					.otherwise(() => true),
			},
		];
	});
};
