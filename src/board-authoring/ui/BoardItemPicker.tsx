import { StudioItemSearchThumbnail } from "~/authoring-form/ui/StudioItemSearchThumbnail";
import { useBoardItemPickerController } from "~/board-authoring/ui/useBoardItemPickerController";
import { ItemSpotlight } from "~/ui/ui/ItemSpotlight";

interface BoardItemPickerProps extends useBoardItemPickerController.Props {}

/** Selects one canonical item for an authored board. */
export const BoardItemPicker = (props: BoardItemPickerProps) => {
	const controller = useBoardItemPickerController(props);
	return (
		<ItemSpotlight
			dataUi="StudioBoardItemPicker"
			emptyMessage="No items can be placed here."
			footer={
				<p className="text-center text-xs text-muted">
					↑↓ select · Enter choose · Esc close
				</p>
			}
			onCloseFn={props.onCloseFn}
			onSelectItemFn={controller.selectItemFn}
			searchFn={controller.searchFn}
			options={controller.options.map((option) => ({
				artwork: <StudioItemSearchThumbnail item={controller.items.get(option.id)} />,
				itemUid: option.id,
				label: option.label,
				terms: option.terms,
				identityTerms: option.identityTerms,
				descriptionTerms: option.descriptionTerms,
				keywordTerms: option.keywordTerms,
			}))}
			placement="viewport"
		/>
	);
};
