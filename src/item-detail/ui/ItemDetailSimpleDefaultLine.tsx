import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemLineInputs } from "~/item-detail/ui/ItemLineInputs";
import { ItemSimpleDefaultControls } from "~/item-detail/ui/ItemSimpleDefaultControls";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { LineExecutionDefinition } from "~/line-execution/type/LineExecutionDefinition";

interface ItemDetailSimpleDefaultLineProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
	readonly line: LineExecutionDefinition;
}

/** A detailed Line adds its cost and description to Simple facts, without full-view job controls. */
export const ItemDetailSimpleDefaultLine = ({
	detail,
	line,
	disabled,
	stale,
	target,
}: ItemDetailSimpleDefaultLineProps) => {
	const { translateLineFn } = useGamePackTranslation();
	return (
		<div
			className="grid min-h-full items-center"
			data-ui="ItemDetailSimpleDefaultLine"
		>
			<ItemInfo
				detail={detail}
				stale={stale}
				layout="simple"
				requirements={
					stale || line.input.length === 0 ? undefined : (
						<ItemLineInputs
							compact
							layout="strip"
							ownerItemId={target.kind === "runtime" ? target.itemId : undefined}
							line={line}
							lineActionDisabled={
								!detail.canMake ||
								!detail.defaultLinePlayReady ||
								detail.activeJob !== undefined
							}
							disabled={disabled}
							ruleDisabled={detail.defaultLineDisabled}
						/>
					)
				}
				descriptionFooter={
					stale || !line.description ? undefined : (
						<p
							className="mt-4 text-sm leading-relaxed whitespace-pre-wrap text-muted first:mt-0"
							data-ui="ItemSimpleLineDescription"
						>
							{translateLineFn(line.lineUid, "description", line.description)}
						</p>
					)
				}
			>
				<ItemSimpleDefaultControls
					detail={detail}
					line={line}
					target={target}
					disabled={disabled}
					stale={stale}
				/>
			</ItemInfo>
		</div>
	);
};
