import { motion } from "motion/react";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemLines } from "~/item-detail/ui/ItemLines";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { useItemDetailLayoutController } from "~/item-detail/ui/useItemDetailLayoutController";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";

interface ItemDetailSimpleDefaultLineProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
	readonly line: LineSchema.Type;
}

/** Owns the Simple/Direct detailed-recipe composition independently of the Default Item view. */
export const ItemDetailSimpleDefaultLine = ({
	detail: item,
	line,
	disabled,
	stale,
	target,
}: ItemDetailSimpleDefaultLineProps) => {
	const header = useItemDetailLayoutController({
		firstLineUid: stale ? undefined : line.uid,
	});
	const { translateItemFn } = useGamePackTranslation();
	const { translate } = useGameTranslation();
	return (
		<div
			ref={header.hostRef}
			className="group/item-detail-layout relative flex min-h-full flex-col [--ak-item-detail-info-width:min(var(--ak-item-detail-info-max-width),calc(100cqw-2.5rem))] [--ak-item-detail-intro-height:max(6rem,calc(100cqh-var(--ak-item-detail-line-space)-2.5rem))] [--ak-item-detail-artwork-size:min(var(--ak-item-detail-intro-height),calc((var(--ak-item-detail-info-width)-3rem)/2))]"
			{...readDataUiFn({
				dataUi: "ItemDetailSimpleDefaultLine",
				state: {
					measured: header.measured,
				},
			})}
		>
			<motion.header
				data-ui="ItemDetailHeader"
				className="sticky top-0 z-[5] -mb-[var(--ak-item-detail-header-height)] flex h-[var(--ak-item-detail-header-height)] shrink-0 items-center gap-3 border-b border-line bg-surface/95 pt-2 pr-20 pl-6 backdrop-blur-md"
				style={{
					opacity: header.opacity,
					y: header.y,
				}}
			>
				<ItemArtwork
					className="size-10"
					sourceUrl={item.sourceUrl}
					compositeUrl={item.compositeUrl}
				/>
				<span className="min-w-0 truncate text-xl font-semibold text-foreground">
					{translateItemFn(item.itemUid, "title", item.title)}
					{stale ? translate(" · Gone") : null}
				</span>
			</motion.header>
			<ItemInfo
				detail={item}
				stale={stale}
				layout="default"
			/>
			{stale ? null : (
				<ItemLines
					lines={[
						line,
					]}
					allowDefaultSelection={false}
					ownerItemId={target.kind === "runtime" ? target.itemId : undefined}
					disabled={disabled}
					makeDisabled={!item.canMake}
					disabledLineUids={item.disabledLineUids}
					lineBlockingHints={item.lineBlockingHints}
					materialVisualAvailableLineUids={item.materialVisualAvailableLineUids}
					queueReadyLineUids={item.queueReadyLineUids}
					playReadyLineUids={item.playReadyLineUids}
				/>
			)}
		</div>
	);
};
