import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { ItemDetailSimpleLine } from "~/item-detail/ui/ItemDetailSimpleLine";
import { ItemDetailSimpleDefaultLine } from "~/item-detail/ui/ItemDetailSimpleDefaultLine";

interface ItemDetailSimpleProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
}

/** Simple Production exposes only their visible effective Default, with an independently owned layout. */
export const ItemDetailSimple = (props: ItemDetailSimpleProps) => {
	const line = props.detail.lines.find((line) => line.uid === props.detail.defaultLine?.uid);
	return line?.ui === "default" ? (
		<ItemDetailSimpleDefaultLine
			{...props}
			line={line}
		/>
	) : (
		<ItemDetailSimpleLine
			{...props}
			line={line}
		/>
	);
};
