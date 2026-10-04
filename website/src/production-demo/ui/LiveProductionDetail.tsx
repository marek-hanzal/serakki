import { readWebsiteLineBindingFn } from "../../playground/fn/readWebsiteLineBindingFn";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { ItemLines } from "~/item-detail/ui/ItemLines";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { useProductionDemoController } from "./useProductionDemoController";
import {
	readWebsiteResourceUrlFn,
	websitePlayground,
} from "../../playground/config/websitePlayground";

const translator = createTranslatorFn({
	translations: {},
});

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
			disabledLineUids={detail.disabledLineUids}
			lineBlockingHints={detail.lineBlockingHints}
			materialVisualAvailableLineUids={detail.materialVisualAvailableLineUids}
			playReadyLineUids={detail.playReadyLineUids}
			ownerItemId={ownerItemId}
			disabled={stale}
			makeDisabled={!detail.canMake}
		/>
	);
};

export default function LiveProductionDetail(props: useProductionDemoController.Props) {
	const { session, ownerItemId, failed } = useProductionDemoController(props);
	const binding = readWebsiteLineBindingFn(websitePlayground.config);
	const owner =
		binding === undefined ? undefined : websitePlayground.config.items[binding.itemUid];
	let content = (
		<div
			className="production-demo-status"
			data-nosnippet=""
		>
			Opening the workshop…
		</div>
	);
	if (failed)
		content = (
			<div
				className="production-demo-status"
				data-nosnippet=""
			>
				This workshop couldn’t start. Reload the page to try again.
			</div>
		);
	else if (session !== undefined && ownerItemId !== undefined)
		content = (
			<GameEngineProvider game={session.game}>
				<TranslationContext value={translator}>
					<ProductionLines ownerItemId={ownerItemId} />
				</TranslationContext>
			</GameEngineProvider>
		);
	return (
		<div
			className="live-production-detail"
			data-ui="LiveProductionDetail"
			onContextMenu={(event) => event.preventDefault()}
		>
			<header className="production-demo-heading">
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
				<h3>{owner?.description}</h3>
			</header>
			<div className="production-demo-lines">{content}</div>
		</div>
	);
}
