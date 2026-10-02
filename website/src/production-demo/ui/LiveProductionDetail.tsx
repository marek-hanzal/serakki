import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { useItemDetailSceneController } from "~/item-detail/ui/useItemDetailSceneController";
import { ItemLines } from "~/item-detail/ui/ItemLines";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { useProductionDemoController } from "./useProductionDemoController";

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
	let content = <p className="production-demo-status">Opening the workshop…</p>;
	if (failed)
		content = (
			<p className="production-demo-status">
				This workshop couldn’t start. Try restocking it.
			</p>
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
				<ItemArtwork
					sourceUrl={
						props.healing
							? "/media/healing-demo/healing-kit.webp"
							: "/media/production-demo/workshop.webp"
					}
					size="lg"
				/>
				<div>
					<h3>
						{props.healing
							? "The Department of Second Chances"
							: "The Department of Good Intentions"}
					</h3>
					<p>
						{props.healing
							? "Two recipes. One bear worth saving."
							: "Two short recipes. A few supplies. Plenty of room for a glorious mistake."}
					</p>
				</div>
			</header>
			<div className="production-demo-lines">{content}</div>
		</div>
	);
}
