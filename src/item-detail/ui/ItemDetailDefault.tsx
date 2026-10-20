import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemLines } from "~/item-detail/ui/ItemLines";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

interface ItemDetailDefaultProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
}

/** Half-growth spacers animate the free space without snapping to full centering. */
export const ItemDetailDefault = ({ detail, disabled, stale, target }: ItemDetailDefaultProps) => (
	<div
		className="flex min-h-full flex-col before:grow-0 before:transition-[flex-grow] before:duration-300 before:ease-in-out after:grow-0 after:transition-[flex-grow] after:duration-300 after:ease-in-out data-[ui-has-lines=false]:before:grow-[0.5] data-[ui-has-lines=false]:after:grow-[0.5]"
		{...readDataUiFn({
			dataUi: "ItemDetailDefault",
			state: {
				hasLines: !stale && detail.lines.length > 0,
			},
		})}
	>
		<ItemInfo
			detail={detail}
			stale={stale}
		/>
		{stale ? null : (
			<ItemLines
				key={`${target.kind}:${target.kind === "runtime" ? target.itemId : target.itemUid}`}
				lines={detail.lines}
				disabledLineUids={detail.disabledLineUids}
				lineBlockingHints={detail.lineBlockingHints}
				materialVisualAvailableLineUids={detail.materialVisualAvailableLineUids}
				playReadyLineUids={detail.playReadyLineUids}
				ownerItemId={target.kind === "runtime" ? target.itemId : undefined}
				disabled={disabled}
				makeDisabled={!detail.canMake}
			/>
		)}
	</div>
);
