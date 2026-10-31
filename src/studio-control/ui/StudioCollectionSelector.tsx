import { CopyPlus, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import { useStudioCollectionSelectorController } from "./useStudioCollectionSelectorController";

interface StudioCollectionSelectorProps extends useStudioCollectionSelectorController.Props {
	readonly children: (activeIndex: number) => ReactNode;
	readonly dataUi?: string;
	readonly error?: string;
	readonly label: string;
	readonly navigationCard?: boolean;
	readonly navigationHeader?: ReactNode;
	readonly renderItemContentFn?: (index: number, label: string) => ReactNode;
	readonly renderItemPreviewFn?: (index: number) => ReactNode;
	readonly renderSelectedItemDescriptionFn?: (index: number) => ReactNode;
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
	renderSelectedItemDescriptionFn,
	renderSelectedItemPreviewFn,
	focusRequest,
}: StudioCollectionSelectorProps) => {
	const {
		activeIndex,
		searchOptions,
		selectIndexFn,
		addFn,
		duplicateFn,
		removeFn,
		appendOptions,
	} = useStudioCollectionSelectorController({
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
				<div className="flex shrink-0 items-center">
					{appendOptions !== undefined ? (
						<ActionMenu
							options={appendOptions}
							renderTriggerFn={(props) => (
								<StudioIconButton
									data-action="open collection add options"
									{...props}
									disabled={appendOptions.every((option) => option.disabled)}
									data-ui="StudioCollectionAdd"
								>
									<Plus className="size-5" />
								</StudioIconButton>
							)}
						/>
					) : null}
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
							disabled={activeIndex === undefined}
							onClick={duplicateFn}
						>
							<CopyPlus className="size-4" />
						</StudioIconButton>
					)}
					{onRemoveFn === undefined ? null : (
						<StudioIconButton
							data-action="remove collection entry"
							data-ui="StudioCollectionRemove"
							disabled={removeDisabled || activeIndex === undefined}
							onClick={removeFn}
						>
							<Trash2 className="size-4" />
						</StudioIconButton>
					)}
				</div>
			</nav>
			{activeIndex === undefined ? null : renderSelectedItemDescriptionFn?.(activeIndex)}
		</>
	);
	return (
		<section
			className="grid min-w-0 gap-4"
			data-ui={dataUi}
		>
			{navigationCard ? <StudioFormCard>{navigation}</StudioFormCard> : navigation}
			{activeIndex === undefined ? null : (
				<div key={activeIndex}>{children(activeIndex)}</div>
			)}
		</section>
	);
};
