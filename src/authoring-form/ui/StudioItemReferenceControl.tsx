import { useTranslator } from "~/translation/ui/useTranslator";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioItemSearchThumbnail } from "~/authoring-form/ui/StudioItemSearchThumbnail";
import { useStudioItemSearchOptions } from "~/authoring-form/ui/useStudioItemSearchOptions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ReactNode } from "react";

interface StudioItemReferenceControlProps {
	readonly description?: ReactNode;
	readonly emptyLabel?: string;
	readonly error?: string;
	readonly includeItemFn?: (item: ItemSchema.Type) => boolean;
	readonly label: string;
	readonly labelVisible?: boolean;
	readonly onChangeFn: (itemUid: string) => void;
	readonly value: string;
	readonly showSelectedPreview?: boolean;
}

/** Reuses the canonical item autocomplete outside direct TanStack field bindings. */
export const StudioItemReferenceControl = ({
	description,
	emptyLabel,
	error,
	includeItemFn,
	label,
	labelVisible = true,
	onChangeFn,
	showSelectedPreview = true,
	value,
}: StudioItemReferenceControlProps) => {
	const translator = useTranslator();
	const { items, options, searchFn } = useStudioItemSearchOptions(includeItemFn);
	return (
		<StudioSearchCombobox
			displaySelectedLabel
			description={description}
			label={label}
			labelVisible={labelVisible}
			emptyLabel={emptyLabel ?? translator.textFn("No items match this search.")}
			error={error}
			options={options}
			searchFn={searchFn}
			value={value}
			onChangeFn={onChangeFn}
			renderPreviewFn={(option) => <StudioItemSearchThumbnail item={items.get(option.id)} />}
			renderSelectedPreviewFn={
				showSelectedPreview
					? (option) => (
							<StudioItemSearchThumbnail
								item={option === undefined ? undefined : items.get(option.id)}
								selected
							/>
						)
					: undefined
			}
		/>
	);
};
