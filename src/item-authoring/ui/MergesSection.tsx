import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import { match, P } from "ts-pattern";
import { MergeOption } from "~/item-authoring/ui/MergeOption";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";

import { Combine } from "lucide-react";
import { useStore } from "@tanstack/react-form";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { MergeDraftDefault } from "~/item-authoring/ui/MergeDraftDefault";
import { MergeField } from "~/item-authoring/ui/MergeField";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useStudioItemOptionLabel } from "~/authoring-form/ui/useStudioItemOptionLabel";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";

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
	readonly invalidMergeFocus?: useStudioCollectionSelectorController.FocusRequest;
	readonly onChangeFn: (value: ProductionDraft.Merge[] | undefined) => void;
	readonly sourceUnitsEnabled: boolean;
	readonly targetItems: GameConfig["itemById"];
	readonly value: ProductionDraft.Merge[] | undefined;
}) => {
	const readItemLabelFn = useStudioItemOptionLabel();
	const project = useStudioProject();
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
				<StudioCapabilityStatus
					actionLabel="Enable"
					icon={Combine}
					onEnableFn={() =>
						onChangeFn([
							structuredClone(MergeDraftDefault),
						])
					}
					title="No merges for this item"
					summary="Define what happens when this item is dropped onto another."
					size="large"
				/>
			) : (
				<>
					<StudioFormSectionDivider
						description={
							<Markdown>
								{
									"A merge starts when you drop this item onto the selected **Merge with** item.\n\n- **Dragged item** decides what happens to the item you moved.\n- **Target item** decides what happens to the item receiving it.\n- **Merge output** may create extra items afterward.\n\nDirection matters: A onto B is not B onto A. Changes start working after **Save**.\n"
								}
							</Markdown>
						}
						title="Merges"
					/>
					<StudioCollectionSelector
						count={merges.length}
						initialSelectedIndex={initialSelectedIndex}
						itemLabelFn={(index) => {
							const merge = merges[index];
							if (merge.action === "space")
								return readSpaceDestinationLabelFn(
									merge.space,
									project.config.spaces,
								);
							const itemUid = merge.target.itemUid;
							return `Merge ${index + 1} — ${readItemLabelFn(
								itemUid,
								"No item selected",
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
							match(merges[index])
								.with(
									{
										target: P.any,
									},
									({ target }) => target.itemUid,
								)
								.otherwise(({ space }) => readSpaceDestinationLabelFn(space)),
							merges[index].action,
							merges[index].effect,
						]}
						itemRelatedSearchTermsFn={(index) =>
							readCapabilityRelatedTermsFn(merges[index], project.config, targetItems)
						}
						label="Merges"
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
					</StudioCollectionSelector>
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
