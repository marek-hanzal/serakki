import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import { match, P } from "ts-pattern";
import { MergeOption } from "~/item-authoring/ui/MergeOption";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";
import { Combine } from "lucide-react";
import { useStore } from "@tanstack/react-form";

import { EditorCapabilityStatus } from "~/editor-control/ui/EditorCapabilityStatus";
import { EditorCollectionSelector } from "~/editor-control/ui/EditorCollectionSelector";
import type { useEditorCollectionSelectorController } from "~/editor-control/ui/useEditorCollectionSelectorController";
import { EditorFormSectionDivider } from "~/editor-control/ui/EditorFormSectionDivider";
import { MergeDraftDefault } from "~/item-authoring/ui/MergeDraftDefault";
import { MergeField } from "~/item-authoring/ui/MergeField";
import { useFormSession } from "~/item-authoring/ui/FormContext";
import { useEditorItemOptionLabel } from "~/authoring-form/ui/useEditorItemSearchOptions";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationIssues";

const MergeFields = ({
	currentItemUid,
	initialSelectedIndex,
	invalidMergeFocus,
	onChangeFn,
	sourceUnitsEnabled,
	targetItems,
	value,
}: {
	readonly currentItemUid: string;
	readonly initialSelectedIndex: number;
	readonly invalidMergeFocus?: useEditorCollectionSelectorController.FocusRequest;
	readonly onChangeFn: (value: ProductionDraft.Merge[] | undefined) => void;
	readonly sourceUnitsEnabled: boolean;
	readonly targetItems: GameConfig["itemById"];
	readonly value: ProductionDraft.Merge[] | undefined;
}) => {
	const translator = useTranslator();
	const readItemLabelFn = useEditorItemOptionLabel();
	const project = useEditorProject();
	const merges = value ?? [];
	const updateFn = (index: number, merge: ProductionDraft.Merge) => {
		const next = [
			...merges,
		];
		next[index] = merge;
		onChangeFn(next);
	};
	return (
		<div className="grid gap-[var(--ak-viewport-gap)]">
			{merges.length === 0 ? (
				<EditorCapabilityStatus
					actionLabel={translator.textFn("Enable")}
					icon={Combine}
					onEnableFn={() =>
						onChangeFn([
							structuredClone(MergeDraftDefault),
						])
					}
					title={translator.textFn("No merges for this item")}
					summary={translator.textFn("Item merges empty title")}
					size="large"
				/>
			) : (
				<>
					<EditorFormSectionDivider
						description={<Mx label="Item merges help" />}
						title={translator.textFn("Merges")}
					/>
					<EditorCollectionSelector
						count={merges.length}
						initialSelectedIndex={initialSelectedIndex}
						itemLabelFn={(index) => {
							const merge = merges[index];
							if (merge.action === "space")
								return readSpaceDestinationLabelFn(
									merge.space,
									translator.textFn,
									project.config.templates,
								);
							const itemUid = merge.target.itemUid;
							return `${translator.textFn("Merge")} ${index + 1} — ${readItemLabelFn(
								itemUid,
								translator.textFn("No item selected"),
							)}`;
						}}
						renderItemContentFn={(index, label) => (
							<MergeOption
								label={label}
								merge={merges[index]}
								items={targetItems}
							/>
						)}
						itemSearchTermsFn={(index) => [
							"target" in merges[index]
								? merges[index].target.itemUid
								: readSpaceDestinationLabelFn(
										merges[index].space,
										translator.textFn,
									),
							merges[index].action,
							merges[index].effect,
						]}
						itemRelatedSearchTermsFn={(index) =>
							readCapabilityRelatedTermsFn(merges[index], targetItems)
						}
						label={translator.textFn("Merges")}
						key={initialSelectedIndex}
						navigationCard
						onAddFn={() =>
							onChangeFn([
								...merges,
								structuredClone(MergeDraftDefault),
							])
						}
						onRemoveFn={(index) => {
							const next = merges.filter((_merge, candidate) => candidate !== index);
							onChangeFn(next.length === 0 ? undefined : next);
						}}
						focusRequest={invalidMergeFocus}
					>
						{(index) => (
							<MergeField
								merge={merges[index]}
								onChangeFn={(merge) => updateFn(index, merge)}
								sourceUnitsEnabled={sourceUnitsEnabled}
								targetUnitsEnabled={match(merges[index])
									.with(
										{
											action: "space",
										},
										() => sourceUnitsEnabled,
									)
									.with(
										{
											action: P.union("use", "consume", "spend"),
										},
										({ target }) => {
											const item = targetItems.get(target.itemUid);
											return item?.uid === currentItemUid
												? sourceUnitsEnabled
												: item?.units !== undefined;
										},
									)
									.exhaustive()}
							/>
						)}
					</EditorCollectionSelector>
				</>
			)}
		</div>
	);
};

export const MergesSection = () => {
	const { canonicalItem, form, mergeIndex, project } = useFormSession();
	const sourceUnitsEnabled = useStore(form.store, (state) => state.values.units !== undefined);
	const merges = useStore(form.store, (state) => state.values.merge);
	const invalidMergeFocus = useFormValidationFocus(merges);
	return (
		<form.Subscribe selector={(state) => state.values.merge}>
			{(merge) => (
				<MergeFields
					currentItemUid={canonicalItem.uid}
					initialSelectedIndex={mergeIndex ?? 0}
					invalidMergeFocus={invalidMergeFocus}
					sourceUnitsEnabled={sourceUnitsEnabled}
					targetItems={project.config.itemById}
					value={merge}
					onChangeFn={(next) => form.setFieldValue("merge", next)}
				/>
			)}
		</form.Subscribe>
	);
};
