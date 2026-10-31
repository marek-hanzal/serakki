import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";

export namespace readItemDefaultProductionConflictsFn {
	export interface Conflict {
		readonly path: DiagnosticPathSchema.Type;
		readonly paths: [
			DiagnosticPathSchema.Type,
			DiagnosticPathSchema.Type,
		];
		readonly productionUids: [
			IdSchema.Type,
			IdSchema.Type,
		];
		readonly message: string;
	}
}

/** The authored Default is an owner-local selection, independent of other project diagnostics. */
export const readItemDefaultProductionConflictsFn = (
	itemUid: IdSchema.Type,
	item: Pick<ItemSchema.Type, "production">,
): readItemDefaultProductionConflictsFn.Conflict[] => {
	const conflicts: readItemDefaultProductionConflictsFn.Conflict[] = [];
	let first:
		| {
				uid: IdSchema.Type;
				path: DiagnosticPathSchema.Type;
		  }
		| undefined;
	for (const [index, production] of (item.production?.lines ?? []).entries()) {
		if (!production.default) continue;
		const path = [
			"items",
			itemUid,
			"production",
			"lines",
			index,
			"default",
		] satisfies DiagnosticPathSchema.Type;
		if (first === undefined) {
			first = {
				uid: production.uid,
				path,
			};
			continue;
		}
		conflicts.push({
			path,
			paths: [
				first.path,
				path,
			],
			productionUids: [
				first.uid,
				production.uid,
			],
			message: `Item ${itemUid} marks both ${first.uid} and ${production.uid} as authored Default Productions.`,
		});
	}
	return conflicts;
};
