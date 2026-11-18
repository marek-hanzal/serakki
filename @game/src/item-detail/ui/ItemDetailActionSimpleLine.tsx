import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemActionControls } from "~/item-detail/ui/ItemActionControls";

/** A Simple recipe needs only its named action below the Item description. */
export const ItemDetailActionSimpleLine = (props: ItemActionControls.Props) => (
	<div
		className="grid min-h-full items-center"
		data-ui="ItemDetailActionSimpleLine"
	>
		<ItemInfo
			detail={props.detail}
			stale={props.stale}
			layout="simple"
		>
			<ItemActionControls {...props} />
		</ItemInfo>
	</div>
);
