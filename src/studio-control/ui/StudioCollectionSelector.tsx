import { ArrowDown, ArrowUp, CopyPlus, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioAddChoice } from "~/studio-control/ui/StudioAddChoice";
import { useStudioCollectionSelectorController } from "./useStudioCollectionSelectorController";

interface StudioCollectionSelectorProps extends useStudioCollectionSelectorController.Props {
	readonly children: (activeIndex: number) => ReactNode;
	readonly dataUi?: string;
	readonly error?: string;
	readonly label: string;
	readonly navigationCard?: boolean;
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
	removeDisabled = false,
	renderItemContentFn,
	renderItemPreviewFn,
	renderSelectedItemPreviewFn,
	focusRequest,
}: StudioCollectionSelectorProps) => {
	const {
		activeIndex,
		selectionKey,
		moveFn,
		navigationRef,
		searchOptions,
		selectIndexFn,
		addFn,
		duplicateFn,
		removeFn,
		removeAvailable,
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
		removeDisabled,
		focusRequest,
	});
	const navigation = (
		<>
			{navigationHeader}
			<nav
				ref={navigationRef}
				className="flex min-w-0 items-start gap-2"
			>
				<div className="min-w-0 flex-1">
					<StudioSearchCombobox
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
					{onDuplicateFn === undefined ? null : (
						<StudioIconButton
							data-action="duplicate collection entry"
							data-ui="StudioCollectionDuplicate"
							tabIndex={-1}
							disabled={activeIndex === undefined}
							onClick={duplicateFn}
						>
							<CopyPlus className="size-4" />
						</StudioIconButton>
					)}
					{onRemoveFn === undefined && onRemoveEmptyFn === undefined ? null : (
						<StudioIconButton
							data-action="remove collection entry"
							data-ui="StudioCollectionRemove"
							tabIndex={-1}
							disabled={!removeAvailable}
							onClick={removeFn}
						>
							<Trash2 className="size-4" />
						</StudioIconButton>
					)}
					{onMoveFn === undefined ? null : (
						<>
							<StudioIconButton
								data-action="move collection entry up"
								data-ui="StudioCollectionMoveUp"
								title="Move up"
								tabIndex={-1}
								disabled={activeIndex === undefined || activeIndex === 0}
								onClick={() => moveFn(-1)}
							>
								<ArrowUp className="size-4" />
							</StudioIconButton>
							<StudioIconButton
								data-action="move collection entry down"
								data-ui="StudioCollectionMoveDown"
								title="Move down"
								tabIndex={-1}
								disabled={activeIndex === undefined || activeIndex === count - 1}
								onClick={() => moveFn(1)}
							>
								<ArrowDown className="size-4" />
							</StudioIconButton>
						</>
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
			{navigationCard ? <StudioFormCard>{navigation}</StudioFormCard> : navigation}
			{activeIndex === undefined ? null : (
				<div key={selectionKey}>{children(activeIndex)}</div>
			)}
		</section>
	);
};
