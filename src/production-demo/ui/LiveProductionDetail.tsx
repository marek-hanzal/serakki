import { Scrollable } from "~/ui/ui/Scrollable";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { ItemLines } from "~/item-detail/ui/ItemLines";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { useProductionDemoController } from "~/production-demo/ui/useProductionDemoController";
import { readWebsiteResourceUrlFn } from "~/site-playground/fn/readWebsiteResourceUrlFn";
import { websitePlayground } from "~/site-playground/config/websitePlayground";
import { useMemo } from "react";
import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { ItemDetailArtworkProvider } from "~/item-detail/ui/ItemDetailArtworkProvider";

/** Mounts the exact production section used by Item Detail, with the same engine commands. */
const ProductionLines = ({
	target,
	canSubmitFn,
}: {
	readonly target: Extract<
		ItemDetailControl.Target,
		{
			kind: "runtime";
		}
	>;
	readonly canSubmitFn: useProductionDemoController.Output["canSubmitFn"];
}) => {
	const { detail, stale } = useItemDetailSceneController({
		target,
	});
	const intent = useMemo(
		() => ({
			canSubmitFn,
			origin: {
				kind: "detail" as const,
				watchId: target.watchId,
			},
		}),
		[
			canSubmitFn,
			target.watchId,
		],
	);
	return detail === undefined ? null : (
		<ItemDetailIntentContext.Provider value={intent}>
			<ItemDetailProjectionContext value={detail.projection}>
				<ItemLines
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
					ownerItemId={target.itemId}
					disabled={stale}
					makeDisabled={!detail.canMake}
				/>
			</ItemDetailProjectionContext>
		</ItemDetailIntentContext.Provider>
	);
};

export default function LiveProductionDetail(props: useProductionDemoController.Props) {
	const { session, target, failed, canSubmitFn } = useProductionDemoController(props);
	const owner = websitePlayground.production?.item;
	let content = (
		<div
			className="p-9 text-muted"
			data-nosnippet=""
		>
			Opening the workshop…
		</div>
	);
	if (failed)
		content = (
			<div
				className="p-9 text-muted"
				data-nosnippet=""
			>
				This workshop couldn’t start. Reload the page to try again.
			</div>
		);
	else if (session !== undefined && target !== undefined)
		content = (
			<GameEngineProvider game={session.game}>
				<ItemDetailArtworkProvider>
					<ProductionLines
						target={target}
						canSubmitFn={canSubmitFn}
					/>
				</ItemDetailArtworkProvider>
			</GameEngineProvider>
		);
	return (
		<div
			className="flex h-full flex-col text-base leading-normal"
			data-ui="LiveProductionDetail"
			onContextMenu={(event) => event.preventDefault()}
		>
			<header className="flex items-center gap-5 border-b border-border-dark px-6 py-5">
				{owner === undefined ? null : (
					<ItemArtwork
						sourceUrl={readWebsiteResourceUrlFn(owner.artwork.artworkUid)}
						size="lg"
					/>
				)}
				<h3 className="m-0 text-xl leading-normal">{owner?.description}</h3>
			</header>
			<Scrollable className="min-h-0 flex-1 [scrollbar-color:var(--color-scrollbar)_transparent]">
				{content}
			</Scrollable>
		</div>
	);
}
