import { ItemInfo } from "~/item-detail/ui/ItemInfo";
import { ItemLines } from "~/item-detail/ui/ItemLines";
import type { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { motion } from "motion/react";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useItemDetailLayoutController } from "~/item-detail/ui/useItemDetailLayoutController";
import { ItemDetailArtwork } from "~/item-detail/ui/ItemDetailArtwork";
import { match } from "ts-pattern";

interface ItemDetailDefaultProps {
	readonly detail: useItemDetailSceneController.Detail;
	readonly disabled: boolean;
	readonly stale: boolean;
	readonly target: ItemDetailControl.Target;
}

/** Derive the intro budget beside its measured row reserve; inherited variables would freeze it. */
export const ItemDetailDefault = ({ detail, disabled, stale, target }: ItemDetailDefaultProps) => {
	const header = useItemDetailLayoutController({
		firstLineUid: stale
			? undefined
			: (detail.lines[0]?.uid ?? detail.detachedJobs[0]?.executionUid),
	});
	const { translateItemFn } = useGamePackTranslation();
	const { translate } = useGameTranslation();
	const lineIdentity = stale
		? undefined
		: match(target)
				.with(
					{
						kind: "runtime",
					},
					({ itemId }) => ({
						key: `runtime:${itemId}`,
						ownerItemId: itemId,
					}),
				)
				.with(
					{
						kind: "definition",
					},
					({ itemUid }) => ({
						key: `definition:${itemUid}`,
						ownerItemId: undefined,
					}),
				)
				.exhaustive();
	return (
		<div
			ref={header.hostRef}
			className="group/item-detail-layout [--ak-item-detail-info-width:min(var(--ak-item-detail-info-max-width),calc(100cqw-2.5rem))] [--ak-item-detail-intro-height:max(6rem,calc(100cqh-var(--ak-item-detail-line-space)-2.5rem))] [--ak-item-detail-artwork-size:min(var(--ak-item-detail-intro-height),calc((var(--ak-item-detail-info-width)-3rem)/2))] relative flex min-h-full flex-col before:grow-0 before:transition-[flex-grow] before:duration-300 before:ease-in-out after:grow-0 after:transition-[flex-grow] after:duration-300 after:ease-in-out data-[ui-has-lines=false]:before:grow-[0.5] data-[ui-has-lines=false]:after:grow-[0.5]"
			{...readDataUiFn({
				dataUi: "ItemDetailDefault",
				state: {
					hasLines: !stale && (detail.lines.length > 0 || detail.detachedJobs.length > 0),
					measured: header.measured,
				},
			})}
		>
			<motion.div
				className="sticky top-0 z-[5] -mb-[var(--ak-item-detail-header-height)] flex h-[var(--ak-item-detail-header-height)] shrink-0 items-center gap-3 border-b border-line bg-surface/95 pt-2 pr-20 pl-6 backdrop-blur-md"
				data-ui="ItemDetailHeader"
				style={{
					opacity: header.opacity,
					y: header.y,
				}}
			>
				<ItemDetailArtwork
					itemUid={detail.itemUid}
					material={detail.artworkMaterial}
					className="size-10"
				/>
				<span className="min-w-0 truncate text-xl font-semibold text-foreground">
					{translateItemFn(detail.itemUid, "title", detail.title)}
					{stale ? translate(" · Gone") : null}
				</span>
			</motion.div>
			<ItemInfo
				detail={detail}
				stale={stale}
				layout="default"
			/>
			{lineIdentity === undefined ? null : (
				<ItemLines
					key={lineIdentity.key}
					lines={detail.lines}
					ownerItemUid={detail.itemUid}
					detachedJobs={detail.detachedJobs}
					allowDefaultSelection={detail.ui === "production"}
					disabledLineUids={detail.disabledLineUids}
					lineRuntimeMs={detail.lineRuntimeMs}
					lineBlockingHints={detail.lineBlockingHints}
					materialVisualAvailableLineUids={detail.materialVisualAvailableLineUids}
					queueReadyLineUids={detail.queueReadyLineUids}
					playReadyLineUids={detail.playReadyLineUids}
					ownerItemId={lineIdentity.ownerItemId}
					disabled={disabled}
					makeDisabled={!detail.canMake}
				/>
			)}
		</div>
	);
};
