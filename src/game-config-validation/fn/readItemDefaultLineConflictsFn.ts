import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";

export namespace readItemDefaultLineConflictsFn {
	export interface Conflict {
		readonly path: DiagnosticPathSchema.Type;
		readonly paths: [
			DiagnosticPathSchema.Type,
			DiagnosticPathSchema.Type,
		];
		readonly lineUids: [
			IdSchema.Type,
			IdSchema.Type,
		];
		readonly message: string;
	}
}

/** The authored Default is an owner-local selection, independent of other project diagnostics. */
export const readItemDefaultLineConflictsFn = (
	itemUid: IdSchema.Type,
	item: Pick<ItemSchema.Type, "lines">,
): readItemDefaultLineConflictsFn.Conflict[] => {
	const conflicts: readItemDefaultLineConflictsFn.Conflict[] = [];
	let first:
		| {
				uid: IdSchema.Type;
				path: DiagnosticPathSchema.Type;
		  }
		| undefined;
	for (const [index, line] of item.lines.entries()) {
		if (!line.default) continue;
		const path = [
			"items",
			itemUid,
			"lines",
			index,
			"default",
		] satisfies DiagnosticPathSchema.Type;
		if (first === undefined) {
			first = {
				uid: line.uid,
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
			lineUids: [
				first.uid,
				line.uid,
			],
			message: `Item ${itemUid} marks both ${first.uid} and ${line.uid} as authored default lines.`,
		});
	}
	return conflicts;
};
