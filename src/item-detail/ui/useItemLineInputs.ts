import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { useContext } from "react";
import { match } from "ts-pattern";

import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import type { projectItemLineInputsFn } from "~/item-detail-read/fn/projectItemLineInputsFn";

export namespace useItemLineInputs {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly ownerItemUid?: IdSchema.Type;
		readonly line: Pick<ProductionLineSchema.Type, "uid" | "input">;
	}
}

/** Adds authored labels and quantities to the exact displayed slot projection. */
export const useItemLineInputs = ({
	ownerItemId,
	ownerItemUid,
	line,
}: useItemLineInputs.Props): readonly projectItemLineInputsFn.Input[] => {
	const detail = useContext(ItemDetailProjectionContext);
	if (detail === undefined || detail.target.kind === "unavailable") return [];
	if (
		ownerItemId !== undefined &&
		(detail.target.kind === "definition" || detail.target.itemId !== ownerItemId)
	)
		return [];
	const projected =
		detail.lines.find((candidate) => candidate.productionUid === line.uid) ??
		(detail.defaultLine?.productionUid === line.uid ? detail.defaultLine : undefined);
	if (projected === undefined) return [];
	return projected.inputs.map((input) =>
		match({
			input,
			authored: line.input[input.inputIndex],
		})
			.returnType<projectItemLineInputsFn.Input>()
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
					counterOwnerItemUid: ownerItemUid,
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
