import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUsesFn } from "./readItemLineUsesFn";
import { selectItemsFn } from "./selectItemsFn";

/** Self namespaces belong to actual consumers, independently of the authored Line's definition owner. */
export const readItemLineSubjectsFn = ({
	item,
	lineUid,
	items,
	executionUid,
}: {
	readonly item: ItemSchema.Type;
	readonly lineUid: string;
	readonly items: readonly ItemSchema.Type[];
	readonly executionUid?: string;
}) => {
	const subjects = new Map<string, ItemSchema.Type>();
	for (const use of readItemLineUsesFn({
		item,
	}).filter(
		(use) =>
			use.lineUid === lineUid && (executionUid === undefined || use.uid === executionUid),
	)) {
		const merge =
			use.type === "merge" ? item.merge?.find(({ uid }) => uid === use.sourceUid) : undefined;
		const selected = match({
			use,
			merge,
		})
			.with(
				{
					use: {
						type: "merge",
						mergeBranch: "target",
					},
					merge: {
						on: "dragged",
					},
				},
				({ merge }) =>
					selectItemsFn({
						items,
						selector: merge.target,
					}),
			)
			.with(
				{
					use: {
						type: "merge",
						mergeBranch: "dragged",
					},
					merge: {
						on: "received",
					},
				},
				() => items,
			)
			.otherwise(() => [
				item,
			]);
		for (const subject of selected) subjects.set(subject.uid, subject);
	}
	return subjects.size === 0
		? [
				item,
			]
		: [
				...subjects.values(),
			];
};
