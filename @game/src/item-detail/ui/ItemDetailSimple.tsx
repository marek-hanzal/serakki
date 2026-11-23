import { isMatching, P } from "ts-pattern";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemLineInputs } from "~/item-detail/ui/ItemLineInputs";
import { ItemActionControls } from "~/item-detail/ui/ItemActionControls";
import type { useItemDetailPresentation } from "~/item-detail/ui/useItemDetailPresentation";

/**
 * Simple Items present their facts; an Action adds its sole visible recipe below them.
 * A detailed (default-ui) recipe also shows its cost and description, never full-view job controls.
 */
export const ItemDetailSimple = ({
	detail,
	disabled,
	stale,
	target,
}: useItemDetailPresentation.ContentProps) => {
	const { translateLineFn } = useGamePackTranslation();
	const projection = detail.projection;
	const action = detail.ui === "action";
	const line = action
		? detail.lines.find(
				(candidate) => candidate.uid === projection.actionLine?.productionUid,
			)
		: undefined;
	const detailed = !stale && line?.ui === "default" ? line : undefined;
	// A missing Action projection is rule-disabled without an explanation.
	const ruleDisabled = projection.actionLine?.enabled !== true;
	const projectedTarget = isMatching(
		{
			target: {
				kind: P.union("live", "removed"),
				itemId: target.itemId,
			},
		},
		projection,
	);
	const projectedAction =
		projection.actionLine?.productionUid === detailed?.uid ? projection.actionLine : null;
	const projected =
		detailed === undefined || !projectedTarget
			? undefined
			: (projection.lines.find((candidate) => candidate.productionUid === detailed.uid) ??
				projectedAction ??
				undefined);
	return (
		<div
			className="grid min-h-full items-center"
			data-ui="ItemDetailSimple"
		>
			<ItemInfo
				detail={detail}
				stale={stale}
				layout="simple"
				requirements={
					detailed === undefined || detailed.input.length === 0 ? undefined : (
						<ItemLineInputs
							compact
							ownerItemId={target.itemId}
							line={detailed}
							projected={projected}
							disabled={disabled}
							ruleDisabled={ruleDisabled}
						/>
					)
				}
				descriptionFooter={
					detailed?.description ? (
						<p
							className="mt-4 text-sm leading-relaxed whitespace-pre-wrap text-muted first:mt-0"
							data-ui="ItemSimpleLineDescription"
						>
							{translateLineFn(detailed.uid, "description", detailed.description)}
						</p>
					) : undefined
				}
			>
				{action ? (
					<ItemActionControls
						detail={detail}
						line={line}
						target={target}
						disabled={disabled}
						stale={stale}
						ruleDisabled={ruleDisabled}
					/>
				) : null}
			</ItemInfo>
		</div>
	);
};
