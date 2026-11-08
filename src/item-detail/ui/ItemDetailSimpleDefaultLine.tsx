import { match } from "ts-pattern";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemLineInputs } from "~/item-detail/ui/ItemLineInputs";
import { ItemSimpleDefaultControls } from "~/item-detail/ui/ItemSimpleDefaultControls";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";

interface ItemDetailSimpleDefaultLineProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
	readonly line: ProductionLineSchema.Type;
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
							ownerItemId={match(target)
								.with(
									{
										kind: "runtime",
									},
									(target) => target.itemId,
								)
								.otherwise(() => undefined)}
							ownerItemUid={detail.itemUid}
							line={line}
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
							{translateLineFn(line.uid, "description", line.description)}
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
