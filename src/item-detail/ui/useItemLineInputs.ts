import { useContext } from "react";
import { match } from "ts-pattern";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";

export namespace useItemLineInputs {
	export interface Props extends Omit<readItemLineInputsFx.Props, "runtime"> {}
}

/** Adds authored labels and quantities to the exact displayed slot projection. */
export const useItemLineInputs = ({
	ownerItemId,
	ownerItemUid,
	line,
}: useItemLineInputs.Props): readonly readItemLineInputsFx.Input[] => {
	const detail = useContext(ItemDetailProjectionContext);
	if (detail === undefined || detail.target.kind === "unavailable") return [];
	if (
		ownerItemId !== undefined &&
		(detail.target.kind === "definition" || detail.target.itemId !== ownerItemId)
	)
		return [];
	const projected =
		detail.lines.find(
			(candidate) =>
				candidate.executionUid === line.uid && candidate.lineUid === line.lineUid,
		) ??
		(detail.defaultLine?.executionUid === line.uid &&
		detail.defaultLine.lineUid === line.lineUid
			? detail.defaultLine
			: undefined) ??
		detail.detachedJobs.find(
			(candidate) =>
				candidate.executionUid === line.uid && candidate.lineUid === line.lineUid,
		);
	if (projected === undefined) return [];
	return projected.inputs.map((input) =>
		match({
			input,
			authored: line.input[input.inputIndex],
		})
			.returnType<readItemLineInputsFx.Input>()
			.with(
				{
					input: {
						type: "materials",
					},
					authored: {
						type: "materials",
					},
				},
				({ input, authored }) => ({
					...input,
					selector: authored.query.selector,
					distance: authored.query.distance,
					quantity: authored.quantity,
				}),
			)
			.with(
				{
					input: {
						type: "counter",
					},
					authored: {
						type: "counter",
					},
				},
				({ input, authored }) => ({
					...input,
					counterOwnerItemUid:
						authored.target.type === "self"
							? ownerItemUid
							: authored.target.query.selector.itemUid,
					counterUid: authored.counterUid,
					cost: authored.cost,
				}),
			)
			.otherwise(() => {
				throw new Error(
					"Detail slot projection does not match its immutable Line definition.",
				);
			}),
	);
};
