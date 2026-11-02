import { useContext } from "react";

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
	return projected.inputs.map((input): readItemLineInputsFx.Input => {
		const authored = line.input[input.inputIndex];
		if (input.type === "materials" && authored?.type === "materials")
			return {
				...input,
				selector: authored.query.selector,
				distance: authored.query.distance,
				quantity: authored.quantity,
			};
		if (input.type === "counter" && authored?.type === "counter")
			return {
				...input,
				counterOwnerItemUid:
					authored.target.type === "self"
						? ownerItemUid
						: authored.target.query.selector.itemUid,
				counterUid: authored.counterUid,
				cost: authored.cost,
			};
		throw new Error("Detail slot projection does not match its immutable Line definition.");
	});
};
