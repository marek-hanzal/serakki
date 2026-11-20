import { StudioItemSearchThumbnail } from "~studio/authoring-form/ui/StudioItemSearchThumbnail";
import type { useStudioItemSpotlightController } from "~studio/authoring-shell/ui/useStudioItemSpotlightController";
import { ItemSpotlight } from "~/primitive/ui/ItemSpotlight";

interface StudioItemSpotlightProps extends useStudioItemSpotlightController.Output {}

/** Presents the Studio-wide item lookup over every project workspace. */
export const StudioItemSpotlight = ({
	closeFn,
	items,
	options,
	selectItemFn,
	searchFn,
}: StudioItemSpotlightProps) => {
	return (
		<ItemSpotlight
			sortBy="label"
			dataUi="StudioItemSpotlight"
			emptyMessage="No items match this search."
			footer={
				<p className="text-center text-xs text-muted">↑↓ Select · Enter Open · Esc Close</p>
			}
			onCloseFn={closeFn}
			onSelectItemFn={selectItemFn}
			searchFn={searchFn}
			options={options.map((option) => ({
				artwork: <StudioItemSearchThumbnail item={items.get(option.id)} />,
				itemUid: option.id,
				label: option.label,
				terms: option.terms.map(String),
				identityTerms: option.identityTerms?.map(String),
				descriptionTerms: option.descriptionTerms?.map(String),
				keywordTerms: option.keywordTerms?.map(String),
			}))}
			placement="viewport"
			placeholder="Search item title, ID or type…"
		/>
	);
};
