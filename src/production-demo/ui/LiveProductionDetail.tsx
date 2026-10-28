import { Scrollable } from "~/ui/ui/Scrollable";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { ItemLines } from "~/item-detail/ui/ItemLines";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { useProductionDemoController } from "~/production-demo/ui/useProductionDemoController";
import { readWebsiteResourceUrlFn } from "~/site-playground/fn/readWebsiteResourceUrlFn";
import { websitePlayground } from "~/site-playground/config/websitePlayground";
import { useMemo } from "react";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";

/** Mounts the exact production section used by Item Detail, with the same engine commands. */
const ProductionLines = ({ ownerItemId }: { readonly ownerItemId: string }) => {
	const { detail, stale } = useItemDetailSceneController({
		target: {
			kind: "runtime",
			itemId: ownerItemId,
			origin: null,
		},
	});
	return detail === undefined ? null : (
		<ItemLines
			lines={detail.lines}
			allowDefaultSelection={detail.ui === "default"}
			disabledLineUids={detail.disabledLineUids}
			lineBlockingHints={detail.lineBlockingHints}
			materialVisualAvailableLineUids={detail.materialVisualAvailableLineUids}
			queueReadyLineUids={detail.queueReadyLineUids}
			playReadyLineUids={detail.playReadyLineUids}
			ownerItemId={ownerItemId}
			disabled={stale}
			makeDisabled={!detail.canMake}
		/>
	);
};

export default function LiveProductionDetail(props: useProductionDemoController.Props) {
	const { session, ownerItemId, failed, canSubmitFn } = useProductionDemoController(props);
	const intent = useMemo(
		() => ({
			canSubmitFn,
		}),
		[
			canSubmitFn,
		],
	);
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
	else if (session !== undefined && ownerItemId !== undefined)
		content = (
			<GameEngineProvider game={session.game}>
				<ItemDetailIntentContext.Provider value={intent}>
					<ProductionLines ownerItemId={ownerItemId} />
				</ItemDetailIntentContext.Provider>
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
						sourceUrl={readWebsiteResourceUrlFn(owner.artwork.default[0])}
						compositeUrl={
							owner.artwork.default[1] === undefined
								? undefined
								: readWebsiteResourceUrlFn(owner.artwork.default[1])
						}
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
