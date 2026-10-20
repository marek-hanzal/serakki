import { useTranslator } from "~/translation/ui/useTranslator";
import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import { EditorItemSearchThumbnail } from "~/authoring-form/ui/EditorItemSearchThumbnail";
import { useEditorItemSearchOptions } from "~/authoring-form/ui/useEditorItemSearchOptions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ReactNode } from "react";

interface EditorItemReferenceControlProps {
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
export const EditorItemReferenceControl = ({
	description,
	emptyLabel,
	error,
	includeItemFn,
	label,
	labelVisible = true,
	onChangeFn,
	showSelectedPreview = true,
	value,
}: EditorItemReferenceControlProps) => {
	const translator = useTranslator();
	const { items, options, searchFn } = useEditorItemSearchOptions(includeItemFn);
	return (
		<EditorSearchCombobox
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
			renderPreviewFn={(option) => <EditorItemSearchThumbnail item={items.get(option.id)} />}
			renderSelectedPreviewFn={
				showSelectedPreview
					? (option) => (
							<EditorItemSearchThumbnail
								item={option === undefined ? undefined : items.get(option.id)}
								selected
							/>
						)
					: undefined
			}
		/>
	);
};
