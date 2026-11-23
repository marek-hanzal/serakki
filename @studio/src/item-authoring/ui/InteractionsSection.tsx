import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { useStore } from "@tanstack/react-form";
import { useContext } from "react";
import { ItemSections } from "~studio/item-authoring/constant/ItemSections";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { InteractionDraftDefault } from "~studio/item-authoring/ui/InteractionDraftDefault";
import { InteractionField } from "~studio/item-authoring/ui/InteractionField";
import { InteractionCollectionSelector } from "~studio/item-authoring/ui/InteractionCollectionSelector";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";

/** Direction filters presentation; every edit still addresses the complete canonical collection. */
export const InteractionsSection = ({
	direction,
	onSelectedIndexChangeFn,
}: {
	readonly direction: InteractionSchema.Type["on"];
	readonly onSelectedIndexChangeFn: (index: number | undefined) => void;
}) => {
	const { form, selection } = useFormSession();
	const creation = useStudioUidCreation();
	const panels = useContext(StudioFormPanelsContext);
	const label = direction === "apply" ? "Apply" : "Receive";
	const ownerItem = useStore(form.store, ({ values }) => values);
	const interactions = ownerItem.interactions ?? [];
	const entries = interactions.flatMap((interaction, index) =>
		interaction.on === direction
			? [
					{
						interaction,
						index,
					},
				]
			: [],
	);
	const invalidFocus = useFormValidationFocus(ownerItem.interactions);
	const invalidIndex = entries.findIndex(({ index }) => index === invalidFocus?.index);
	return (
		<div
			className="flex min-h-0 flex-1 flex-col"
			data-ui="StudioItemInteractionsForm"
		>
			{creation.error === undefined ? null : <p>{creation.error}</p>}
			<form.AppField
				name="interactions"
				mode="array"
			>
				{(field) => (
					<InteractionCollectionSelector
						key={direction}
						direction={direction}
						entries={entries}
						item={ownerItem}
						panel={
							panels === undefined
								? undefined
								: {
										root: true,
										initialOpen: entries.some(
											({ index }) => index === selection.interactionIndex,
										),
										title: label,
										entryTitle: `${label} rule`,
										createLabel: `Create ${label} rule`,
										icon: ItemSections.find(({ value }) => value === direction)
											?.icon,
									}
						}
						selectedIndex={Math.max(
							0,
							entries.findIndex(({ index }) => index === selection.interactionIndex),
						)}
						onAddFn={() =>
							creation.createFn((uid) => {
								if (form.state.values !== ownerItem) return false;
								form.setFieldValue("interactions", [
									...interactions,
									{
										...structuredClone(InteractionDraftDefault),
										on: direction,
										uid,
									},
								]);
							})
						}
						onMoveFn={(from, to) => {
							// Swap adjacent visible slots; the opposite direction keeps every canonical position.
							field.swapValues(entries[from].index, entries[to].index);
						}}
						onRemoveFn={(index) => {
							const next = interactions.filter(
								(_interaction, candidate) => candidate !== entries[index].index,
							);
							form.setFieldValue(
								"interactions",
								next.length === 0 ? undefined : next,
							);
						}}
						onSelectedIndexChangeFn={(index) => {
							const current = form.state.values.interactions ?? [];
							const selected = current.filter(
								(interaction) => interaction.on === direction,
							)[index];
							onSelectedIndexChangeFn(
								selected === undefined ? undefined : current.indexOf(selected),
							);
						}}
						focusRequest={
							invalidFocus === undefined || invalidIndex < 0
								? undefined
								: {
										index: invalidIndex,
										attempt: invalidFocus.attempt,
									}
						}
					>
						{(index) => (
							<InteractionField
								interaction={entries[index].interaction}
								onChangeFn={(interaction) =>
									form.setFieldValue(
										"interactions",
										interactions.map((current, candidate) =>
											candidate === entries[index].index
												? interaction
												: current,
										),
									)
								}
							/>
						)}
					</InteractionCollectionSelector>
				)}
			</form.AppField>
		</div>
	);
};
