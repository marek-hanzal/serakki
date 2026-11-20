import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useMemo } from "react";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { useCheatItemSpotlightController } from "~/game-cheat/ui/useCheatItemSpotlightController";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ItemArtwork } from "~/primitive/ui/ItemArtwork";
import { ItemSpotlight } from "~/primitive/ui/ItemSpotlight";

interface CheatItemSpotlightProps extends useCheatItemSpotlightController.Props {}

export const CheatItemSpotlight = (props: CheatItemSpotlightProps) => {
	const { translate } = useGameTranslation();
	const { translateItemFn } = useGamePackTranslation();

	const controller = useCheatItemSpotlightController(props);
	const options = useMemo(
		() =>
			controller.items.map((item) => {
				const title = translateItemFn(item.itemUid, "title", item.title);
				return {
					artwork: <ItemArtwork sourceUrl={item.sourceUrl} />,
					itemUid: item.itemUid,
					label: title,
					secondary: String(item.itemUid),
					terms: [
						String(item.itemUid),
						item.title,
						title,
					],
				};
			}),
		[
			controller.items,
			translateItemFn,
		],
	);
	if (!controller.open) return null;

	return (
		<ItemSpotlight
			sortBy="label"
			canRestoreFocusFn={controller.canRestoreFocusFn}
			dataUi="CheatItemSpotlight"
			emptyMessage={translate("No spawnable items.")}
			placeholder={translate("Search items…")}
			pending={controller.spawnStatus === "pending"}
			footer={
				<div className="min-h-5 text-center text-sm">
					<p
						className="text-muted data-[ui-status=error]:text-danger data-[ui-status=pending]:text-accent"
						{...readDataUiFn({
							dataUi: "CheatItemSpotlightStatus",
							state: {
								status: controller.spawnStatus,
							},
						})}
					>
						{controller.spawnStatusMessage}
					</p>
				</div>
			}
			onCloseFn={controller.closeFn}
			onQueryChangeFn={controller.resetSpawnStatusFn}
			onSelectItemFn={controller.selectItemFn}
			options={options}
			placement="owner"
			resultLimit={10}
		/>
	);
};
