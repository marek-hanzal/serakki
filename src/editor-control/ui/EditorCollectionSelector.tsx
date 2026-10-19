import { useTranslator } from "~/translation/ui/useTranslator";
import { CopyPlus, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { EditorFormCard } from "~/editor-control/ui/EditorFormCard";
import { EditorIconButton } from "~/editor-control/ui/EditorIconButton";
import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import { useEditorCollectionSelectorController } from "./useEditorCollectionSelectorController";

interface EditorCollectionSelectorProps extends useEditorCollectionSelectorController.Props {
	readonly children: (activeIndex: number) => ReactNode;
	readonly dataUi?: string;
	readonly error?: string;
	readonly label: string;
	readonly navigationCard?: boolean;
	readonly navigationHeader?: ReactNode;
	readonly renderItemContentFn?: (index: number, label: string) => ReactNode;
	readonly renderItemPreviewFn?: (index: number) => ReactNode;
	readonly renderSelectedItemPreviewFn?: (index: number | undefined) => ReactNode;
}

/** Shows exactly one selected collection item when the collection is nonempty. */
export const EditorCollectionSelector = ({
	children,
	count,
	dataUi = "EditorCollectionSelector",
	error,
	itemLabelFn,
	itemMetaFn,
	itemSearchTermsFn,
	itemRelatedSearchTermsFn,
	initialSelectedIndex = 0,
	label,
	navigationCard = false,
	navigationHeader,
	onAddFn,
	addOptions,
	onDuplicateFn,
	onRemoveFn,
	removeDisabled = false,
	renderItemContentFn,
	renderItemPreviewFn,
	renderSelectedItemPreviewFn,
	focusRequest,
}: EditorCollectionSelectorProps) => {
	const translator = useTranslator();
	const {
		activeIndex,
		searchOptions,
		selectIndexFn,
		addFn,
		duplicateFn,
		removeFn,
		appendOptions,
	} = useEditorCollectionSelectorController({
		count,
		itemLabelFn,
		itemMetaFn,
		itemSearchTermsFn,
		itemRelatedSearchTermsFn,
		initialSelectedIndex,
		onAddFn,
		addOptions,
		onDuplicateFn,
		onRemoveFn,
		removeDisabled,
		focusRequest,
	});
	const navigation = (
		<>
			{navigationHeader}
			<nav className="flex min-w-0 items-start gap-2">
				<div className="min-w-0 flex-1">
					<EditorSearchCombobox
						disabled={activeIndex === undefined}
						displaySelectedLabel
						emptyLabel={translator.textFn("No matches found.")}
						error={error}
						label={label}
						labelVisible={false}
						optionContentLayout={itemMetaFn === undefined ? "stacked" : "inline"}
						options={searchOptions}
						renderOptionContentFn={
							renderItemContentFn === undefined
								? undefined
								: (option) => renderItemContentFn(Number(option.id), option.label)
						}
						renderPreviewFn={(option) =>
							renderItemPreviewFn?.(Number(option.id)) ?? null
						}
						renderSelectedPreviewFn={
							renderSelectedItemPreviewFn === undefined
								? undefined
								: (option) =>
										renderSelectedItemPreviewFn(
											option === undefined ? undefined : Number(option.id),
										)
						}
						value={activeIndex === undefined ? "" : String(activeIndex)}
						onChangeFn={(index) => selectIndexFn(Number(index))}
					/>
				</div>
				<div className="flex shrink-0 items-center">
					{appendOptions !== undefined ? (
						<ActionMenu
							options={appendOptions}
							renderTriggerFn={(props) => (
								<EditorIconButton
									data-action="open collection add options"
									{...props}
									disabled={appendOptions.every((option) => option.disabled)}
									data-ui="EditorCollectionAdd"
								>
									<Plus className="size-5" />
								</EditorIconButton>
							)}
						/>
					) : null}
					{appendOptions === undefined && onAddFn !== undefined ? (
						<EditorIconButton
							data-action="add collection entry"
							data-ui="EditorCollectionAdd"
							onClick={addFn}
						>
							<Plus className="size-5" />
						</EditorIconButton>
					) : null}
					{onDuplicateFn === undefined ? null : (
						<EditorIconButton
							data-action="duplicate collection entry"
							data-ui="EditorCollectionDuplicate"
							disabled={activeIndex === undefined}
							onClick={duplicateFn}
						>
							<CopyPlus className="size-4" />
						</EditorIconButton>
					)}
					{onRemoveFn === undefined ? null : (
						<EditorIconButton
							data-action="remove collection entry"
							data-ui="EditorCollectionRemove"
							disabled={removeDisabled || activeIndex === undefined}
							onClick={removeFn}
						>
							<Trash2 className="size-4" />
						</EditorIconButton>
					)}
				</div>
			</nav>
		</>
	);
	return (
		<section
			className="grid min-w-0 gap-4"
			data-ui={dataUi}
		>
			{navigationCard ? <EditorFormCard>{navigation}</EditorFormCard> : navigation}
			{activeIndex === undefined ? null : (
				<div key={activeIndex}>{children(activeIndex)}</div>
			)}
		</section>
	);
};
