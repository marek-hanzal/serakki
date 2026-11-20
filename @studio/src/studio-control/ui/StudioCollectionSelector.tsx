import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";

import { StudioCollectionActions } from "~studio/studio-control/ui/StudioCollectionActions";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioIconButton } from "~studio/studio-control/ui/StudioIconButton";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { StudioAddChoice } from "~studio/studio-control/ui/StudioAddChoice";
import { StudioCollectionPanel } from "~studio/studio-control/ui/StudioCollectionPanel";
import { useStudioCollectionSelectorController } from "./useStudioCollectionSelectorController";

interface StudioCollectionSelectorProps extends useStudioCollectionSelectorController.Props {
	readonly children: (activeIndex: number) => ReactNode;
	readonly dataUi?: string;
	readonly error?: string;
	readonly label: string;
	readonly panel?: StudioCollectionPanel.Content;
	readonly navigationCard?: boolean;
	readonly onEntrySelectFn?: (index: number) => void;
	readonly itemKeyFn?: (index: number) => string | number;
	readonly navigationHeader?: ReactNode;
	readonly addChoiceTitle?: string;
	readonly renderItemContentFn?: (index: number, label: string) => ReactNode;
	readonly renderItemPreviewFn?: (index: number) => ReactNode;
	readonly renderSelectedItemPreviewFn?: (index: number | undefined) => ReactNode;
}

/** Shows exactly one selected collection item when the collection is nonempty. */
export const StudioCollectionSelector = ({
	children,
	count,
	dataUi = "StudioCollectionSelector",
	error,
	itemLabelFn,
	itemMetaFn,
	itemSearchTermsFn,
	itemRelatedSearchTermsFn,
	initialSelectedIndex = 0,
	selectedIndex,
	label,
	panel,
	navigationCard = false,
	navigationHeader,
	onAddFn,
	addOptions,
	addChoiceTitle,
	onDuplicateFn,
	onRemoveFn,
	onRemoveEmptyFn,
	onMoveFn,
	onSelectedIndexChangeFn,
	onEntrySelectFn,
	itemKeyFn,
	removeDisabledFn,
	renderItemContentFn,
	renderItemPreviewFn,
	renderSelectedItemPreviewFn,
	focusRequest,
}: StudioCollectionSelectorProps) => {
	const {
		activeIndex,
		selectionKey,
		rowKeys,
		moveFn,
		navigationRef,
		searchOptions,
		selectIndexFn,
		addFn,
		duplicateFn,
		removeFn,
		removeAvailable,
		duplicateIndexFn,
		removeIndexFn,
		moveIndexFn,
		appendOptions,
	} = useStudioCollectionSelectorController({
		count,
		itemLabelFn,
		itemMetaFn,
		itemSearchTermsFn,
		itemRelatedSearchTermsFn,
		initialSelectedIndex,
		selectedIndex,
		onAddFn,
		addOptions,
		onDuplicateFn,
		onRemoveFn,
		onRemoveEmptyFn,
		onMoveFn,
		onSelectedIndexChangeFn,
		removeDisabledFn,
		focusRequest,
	});
	const entryKey =
		activeIndex === undefined ? selectionKey : (itemKeyFn?.(activeIndex) ?? selectionKey);

	if (panel !== undefined)
		return (
			<section
				className="grid min-w-0 gap-4 data-[ui-root=true]:flex data-[ui-root=true]:min-h-0 data-[ui-root=true]:flex-1 data-[ui-root=true]:flex-col"
				{...readDataUiFn({
					dataUi,
					state: {
						root: panel.root === true || panel.inline === true,
					},
				})}
			>
				<StudioCollectionPanel
					activeIndex={activeIndex}
					selectionKey={entryKey}
					rowKeys={
						itemKeyFn === undefined
							? rowKeys
							: searchOptions.map((_, index) => itemKeyFn(index))
					}
					content={panel}
					options={searchOptions}
					appendOptions={appendOptions}
					addChoiceTitle={addChoiceTitle ?? `Add to ${label}`}
					error={error}
					focusRequest={focusRequest}
					onSelectFn={(index) => {
						selectIndexFn(index);
						onEntrySelectFn?.(index);
					}}
					onAddFn={onAddFn === undefined ? undefined : addFn}
					onDuplicateFn={onDuplicateFn === undefined ? undefined : duplicateIndexFn}
					onRemoveFn={onRemoveFn === undefined ? undefined : removeIndexFn}
					onMoveFn={onMoveFn === undefined ? undefined : moveIndexFn}
					removeDisabledFn={removeDisabledFn}
					renderItemContentFn={renderItemContentFn}
				>
					{children}
				</StudioCollectionPanel>
			</section>
		);
	const navigation = (
		<>
			{navigationHeader}
			<nav
				ref={navigationRef}
				className="flex min-w-0 items-start gap-2"
			>
				<div className="min-w-0 flex-1">
					<StudioSearchCombobox
						sortBy={false}
						disabled={activeIndex === undefined}
						displaySelectedLabel
						emptyLabel="No matches found."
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
				<div className="flex shrink-0 items-center empty:hidden">
					{appendOptions === undefined ? null : (
						<StudioAddChoice
							data-action="open collection add options"
							dataUi="StudioCollectionAdd"
							title={addChoiceTitle ?? `Add to ${label}`}
							options={appendOptions}
						/>
					)}
					{appendOptions === undefined && onAddFn !== undefined ? (
						<StudioIconButton
							data-action="add collection entry"
							data-ui="StudioCollectionAdd"
							onClick={addFn}
						>
							<Plus className="size-5" />
						</StudioIconButton>
					) : null}
					<StudioCollectionActions
						index={activeIndex}
						count={count}
						onDuplicateFn={onDuplicateFn === undefined ? undefined : duplicateFn}
						onRemoveFn={
							onRemoveFn === undefined && onRemoveEmptyFn === undefined
								? undefined
								: removeFn
						}
						onMoveFn={onMoveFn === undefined ? undefined : moveFn}
						removeAvailable={removeAvailable}
					/>
				</div>
			</nav>
		</>
	);
	return (
		<section
			className="grid min-w-0 gap-4"
			data-ui={dataUi}
		>
			{navigationCard ? <StudioFormCard>{navigation}</StudioFormCard> : navigation}
			{activeIndex === undefined ? null : <div key={entryKey}>{children(activeIndex)}</div>}
		</section>
	);
};
