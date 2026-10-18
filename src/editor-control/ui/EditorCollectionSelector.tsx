import { useTranslator } from "~/translation/ui/useTranslator";
import { CopyPlus, Plus, Trash2 } from "lucide-react";
import { useLayoutEffect, useState, type ReactNode } from "react";

import { EditorFormCard } from "~/editor-control/ui/EditorFormCard";
import { EditorIconButton } from "~/editor-control/ui/EditorIconButton";
import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import { ActionMenu, type ActionMenuOption } from "~/ui/ui/ActionMenu";

export namespace EditorCollectionSelector {
	export interface FocusRequest {
		readonly index: number;
		readonly attempt: number;
	}
}

interface EditorCollectionSelectorProps {
	readonly children: (activeIndex: number) => ReactNode;
	readonly count: number;
	readonly dataUi?: string;
	readonly error?: string;
	readonly itemLabelFn: (index: number) => string;
	readonly itemMetaFn?: (index: number) => string | undefined;
	readonly itemRelatedSearchTermsFn?: (index: number) => ReadonlyArray<string>;
	readonly itemSearchTermsFn?: (index: number) => ReadonlyArray<string>;
	readonly initialSelectedIndex?: number;
	readonly label: string;
	readonly navigationCard?: boolean;
	readonly navigationHeader?: ReactNode;
	readonly onAddFn?: () => void;
	readonly addOptions?: readonly ActionMenuOption[];
	readonly onDuplicateFn?: (activeIndex: number) => void;
	readonly onRemoveFn?: (activeIndex: number) => void;
	readonly removeDisabled?: boolean;
	readonly renderItemContentFn?: (index: number, label: string) => ReactNode;
	readonly renderItemPreviewFn?: (index: number) => ReactNode;
	readonly renderSelectedItemPreviewFn?: (index: number | undefined) => ReactNode;
	readonly focusRequest?: EditorCollectionSelector.FocusRequest;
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
	const [selectedIndex, selectIndexFn] = useState(initialSelectedIndex);
	// Validation requests focus once; subsequent user selection still owns the edited entry.
	useLayoutEffect(() => {
		if (focusRequest !== undefined) selectIndexFn(focusRequest.index);
	}, [
		focusRequest?.index,
		focusRequest?.attempt,
	]);
	const activeIndex = count === 0 ? undefined : Math.min(selectedIndex, count - 1);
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
						options={Array.from(
							{
								length: count,
							},
							(_, index) => {
								const optionLabel = itemLabelFn(index);
								const optionMeta = itemMetaFn?.(index);
								return {
									id: String(index),
									relatedTerms: itemRelatedSearchTermsFn?.(index),
									label: optionLabel,
									...(optionMeta === undefined
										? {}
										: {
												meta: optionMeta,
											}),
									terms: [
										optionLabel,
										...(optionMeta === undefined
											? []
											: [
													optionMeta,
												]),
										...(itemSearchTermsFn?.(index) ?? []),
									],
								};
							},
						)}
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
					{addOptions !== undefined ? (
						<ActionMenu
							options={addOptions.map((option) => ({
								...option,
								onSelectFn: () => {
									option.onSelectFn();
									selectIndexFn(count);
								},
							}))}
							renderTriggerFn={(props) => (
								<EditorIconButton
									data-action="open collection add options"
									{...props}
									disabled={addOptions.every((option) => option.disabled)}
									data-ui="EditorCollectionAdd"
								>
									<Plus className="size-5" />
								</EditorIconButton>
							)}
						/>
					) : null}
					{addOptions === undefined && onAddFn !== undefined ? (
						<EditorIconButton
							data-action="add collection entry"
							data-ui="EditorCollectionAdd"
							onClick={() => {
								onAddFn();
								selectIndexFn(count);
							}}
						>
							<Plus className="size-5" />
						</EditorIconButton>
					) : null}
					{onDuplicateFn === undefined ? null : (
						<EditorIconButton
							data-action="duplicate collection entry"
							data-ui="EditorCollectionDuplicate"
							disabled={activeIndex === undefined}
							onClick={() => {
								if (activeIndex === undefined) return;
								onDuplicateFn(activeIndex);
								selectIndexFn(activeIndex + 1);
							}}
						>
							<CopyPlus className="size-4" />
						</EditorIconButton>
					)}
					{onRemoveFn === undefined ? null : (
						<EditorIconButton
							data-action="remove collection entry"
							data-ui="EditorCollectionRemove"
							disabled={removeDisabled || activeIndex === undefined}
							onClick={() => {
								if (removeDisabled || activeIndex === undefined) return;
								onRemoveFn(activeIndex);
								selectIndexFn(Math.max(0, activeIndex - 1));
							}}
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
