import { match } from "ts-pattern";
import { ItemDetailActionSimpleLine } from "~/item-detail/ui/ItemDetailActionSimpleLine";
import { ItemDetailActionDetailedLine } from "~/item-detail/ui/ItemDetailActionDetailedLine";
import type { useItemDetailPresentation } from "~/item-detail/ui/useItemDetailPresentation";

/** Action exposes its sole visible recipe, with an independently owned layout. */
export const ItemDetailAction = (props: useItemDetailPresentation.ContentProps) => {
	const line = props.detail.lines.find((line) => line.uid === props.detail.actionLine?.uid);
	return match(line)
		.with(
			{
				ui: "default",
			},
			(line) => (
				<ItemDetailActionDetailedLine
					{...props}
					line={line}
				/>
			),
		)
		.otherwise((line) => (
			<ItemDetailActionSimpleLine
				{...props}
				line={line}
			/>
		));
};
