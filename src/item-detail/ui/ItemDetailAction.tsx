import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { ItemDetailActionSimpleLine } from "~/item-detail/ui/ItemDetailActionSimpleLine";
import { ItemDetailActionDetailedLine } from "~/item-detail/ui/ItemDetailActionDetailedLine";

interface ItemDetailActionProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
}

/** Action exposes its sole visible recipe, with an independently owned layout. */
export const ItemDetailAction = (props: ItemDetailActionProps) => {
	const line = props.detail.lines.find((line) => line.uid === props.detail.actionLine?.uid);
	return line?.ui === "default" ? (
		<ItemDetailActionDetailedLine
			{...props}
			line={line}
		/>
	) : (
		<ItemDetailActionSimpleLine
			{...props}
			line={line}
		/>
	);
};
