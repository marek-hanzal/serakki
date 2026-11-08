import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { useContext } from "react";
import { isMatching } from "ts-pattern";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { projectItemLineInputsFn } from "~/item-detail-read/fn/projectItemLineInputsFn";

export namespace useItemLineInputs {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly line: Pick<ProductionLineSchema.Type, "uid" | "input">;
	}
}

/** Adds authored labels and quantities to the exact displayed slot projection. */
export const useItemLineInputs = ({
	ownerItemId,
	line,
}: useItemLineInputs.Props): readonly projectItemLineInputsFn.Input[] => {
	const detail = useContext(ItemDetailProjectionContext);
	if (
		detail === undefined ||
		isMatching(
			{
				kind: "unavailable",
			},
			detail.target,
		)
	)
		return [];
	if (
		ownerItemId !== undefined &&
		(isMatching(
			{
				kind: "definition",
			},
			detail.target,
		) ||
			detail.target.itemId !== ownerItemId)
	)
		return [];
	const projected =
		detail.lines.find((candidate) => candidate.productionUid === line.uid) ??
		(detail.actionLine?.productionUid === line.uid ? detail.actionLine : undefined);
	if (projected === undefined) return [];
	return projected.inputs.map((input) => {
		const authored = line.input[input.inputIndex];
		if (authored === undefined)
			throw new Error("Detail slot projection does not match its immutable Line definition.");
		return {
			...input,
			selector: authored.query.selector,
			distance: authored.query.distance,
			quantity: authored.quantity,
		};
	});
};
