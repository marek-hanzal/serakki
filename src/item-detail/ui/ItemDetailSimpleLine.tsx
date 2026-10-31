import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemSimpleDefaultControls } from "~/item-detail/ui/ItemSimpleDefaultControls";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { LineExecutionDefinition } from "~/line-execution/type/LineExecutionDefinition";

interface ItemDetailSimpleLineProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
	readonly line?: LineExecutionDefinition;
}

/** A Simple recipe needs only its named action below the Item description. */
export const ItemDetailSimpleLine = (props: ItemDetailSimpleLineProps) => (
	<div
		className="grid min-h-full items-center"
		data-ui="ItemDetailSimpleLine"
	>
		<ItemInfo
			detail={props.detail}
			stale={props.stale}
			layout="simple"
		>
			<ItemSimpleDefaultControls {...props} />
		</ItemInfo>
	</div>
);
