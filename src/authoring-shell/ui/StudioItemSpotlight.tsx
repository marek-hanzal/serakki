import { useTranslator } from "~/translation/ui/useTranslator";
import { Tx } from "~/translation/ui/Tx";
import { StudioItemSearchThumbnail } from "~/authoring-form/ui/StudioItemSearchThumbnail";
import type { useStudioItemSpotlightController } from "~/authoring-shell/ui/useStudioItemSpotlightController";
import { ItemSpotlight } from "~/ui/ui/ItemSpotlight";

interface StudioItemSpotlightProps extends useStudioItemSpotlightController.Output {}

/** Presents the Studio-wide item lookup over every project workspace. */
export const StudioItemSpotlight = ({
	closeFn,
	items,
	options,
	selectItemFn,
	searchFn,
}: StudioItemSpotlightProps) => {
	const translator = useTranslator();
	return (
		<ItemSpotlight
			dataUi="StudioItemSpotlight"
			emptyMessage={translator.textFn("No items match this search.")}
			footer={
				<p className="text-center text-xs text-muted">
					<Tx label="Item search shortcuts" />
				</p>
			}
			onCloseFn={closeFn}
			onSelectItemFn={selectItemFn}
			searchFn={searchFn}
			options={options.map((option) => ({
				artwork: <StudioItemSearchThumbnail item={items.get(option.id)} />,
				itemUid: option.id,
				label: option.label,
				terms: option.terms,
				identityTerms: option.identityTerms,
				descriptionTerms: option.descriptionTerms,
				keywordTerms: option.keywordTerms,
			}))}
			placement="viewport"
			placeholder={translator.textFn("Search item title, ID or type\u2026")}
		/>
	);
};
