import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { StudioItemSearchThumbnail } from "~studio/authoring-form/ui/StudioItemSearchThumbnail";
import { useStudioItemSearchOptions } from "~studio/authoring-form/ui/useStudioItemSearchOptions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useMemo, type ReactNode } from "react";
import type { StudioValueControlProps } from "~studio/studio-control/type/StudioValueControlProps";

interface StudioItemReferenceControlProps {
	readonly clearLabel?: string;
	readonly description?: ReactNode;
	readonly emptyLabel?: string;
	readonly emptyDescription?: ReactNode;
	readonly error?: string;
	readonly field?: StudioValueControlProps["field"];
	readonly includeItemFn?: (item: ItemSchema.Type) => boolean;
	readonly currentItem?: Pick<ItemSchema.Type, "uid" | "title">;
	readonly label: string;
	readonly labelVisible?: boolean;
	readonly onChangeFn: (itemUid: number) => void;
	readonly value: number;
	readonly showSelectedPreview?: boolean;
}

/** Reuses the canonical item autocomplete outside direct TanStack field bindings. */
export const StudioItemReferenceControl = ({
	clearLabel,
	description,
	emptyLabel,
	emptyDescription = "Create or configure an Item in Game → Items, then return here to choose it.",
	error,
	field,
	includeItemFn,
	currentItem,
	label,
	labelVisible = true,
	onChangeFn,
	showSelectedPreview = true,
	value,
}: StudioItemReferenceControlProps) => {
	const { items, options, searchFn } = useStudioItemSearchOptions(includeItemFn);
	const currentItemUid = currentItem?.uid;
	const currentItemTitle = currentItem?.title ?? "";
	const currentOptions = useMemo(
		() =>
			currentItemUid === undefined
				? options
				: [
						...options.filter(({ id }) => id !== currentItemUid),
						{
							...options.find(({ id }) => id === currentItemUid),
							id: currentItemUid,
							label: currentItemTitle || "Unnamed Item",
							identityTerms: [
								currentItemUid,
								currentItemTitle,
							],
							terms: [
								currentItemUid,
								currentItemTitle,
							],
						},
					],
		[
			options,
			currentItemUid,
			currentItemTitle,
		],
	);
	return (
		<StudioSearchCombobox
			onClearFn={() => onChangeFn(0)}
			missingLabel="Missing Item"
			placeholder="Choose an Item…"
			clearLabel={clearLabel}
			description={description}
			field={field}
			label={label}
			labelVisible={labelVisible}
			emptyLabel={emptyLabel ?? "No items match this search."}
			emptyDescription={emptyDescription}
			error={error}
			options={currentOptions}
			searchFn={currentItem === undefined ? searchFn : undefined}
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
