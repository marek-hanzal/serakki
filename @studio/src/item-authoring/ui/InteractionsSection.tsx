import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { useContext, useRef } from "react";
import { ItemSections } from "~studio/item-authoring/constant/ItemSections";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { InteractionDraftDefault } from "~studio/item-authoring/ui/InteractionDraftDefault";
import { InteractionField } from "~studio/item-authoring/ui/InteractionField";
import { InteractionCollectionSelector } from "~studio/item-authoring/ui/InteractionCollectionSelector";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";

/** Direction filters presentation; every edit still addresses the complete canonical collection. */
export const InteractionsSection = ({
	direction,
	onSelectedIndexChangeFn,
}: {
	readonly direction: InteractionSchema.Type["on"];
	readonly onSelectedIndexChangeFn: (index: number | undefined) => void;
}) => {
	const { value: ownerItem, editFn, selection } = useFormSession();
	const creation = useStudioUidCreation();
	const panels = useContext(StudioFormPanelsContext);
	const label = direction === "apply" ? "Apply" : "Receive";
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
	// Collection edits and their selection change arrive in one event, before the draft re-renders.
	const latestRef = useRef(interactions);
	latestRef.current = interactions;
	const editInteractionsFn = (
		edit: (current: NonNullable<typeof ownerItem.interactions>) => typeof interactions,
	) => {
		const next = edit(latestRef.current);
		latestRef.current = next;
		editFn({
			interactions: next.length === 0 ? undefined : next,
		});
	};
	const { focusRequest } = useFormValidation([
		"interactions",
	]);
	const invalidIndex = entries.findIndex(({ index }) => index === focusRequest?.index);
	return (
		<div
			className="flex min-h-0 flex-1 flex-col"
			data-ui="StudioItemInteractionsForm"
		>
			{creation.error === undefined ? null : <p>{creation.error}</p>}
			<InteractionCollectionSelector
				key={direction}
				direction={direction}
				entries={entries}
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
								icon: ItemSections.find(({ value }) => value === direction)?.icon,
							}
				}
				selectedIndex={Math.max(
					0,
					entries.findIndex(({ index }) => index === selection.interactionIndex),
				)}
				onAddFn={() =>
					creation.createFn((uid) =>
						editInteractionsFn((current) => [
							...current,
							{
								...structuredClone(InteractionDraftDefault),
								on: direction,
								uid,
							},
						]),
					)
				}
				onMoveFn={(from, to) => {
					// Swap adjacent visible slots; the opposite direction keeps every canonical position.
					const left = entries[from].index;
					const right = entries[to].index;
					editInteractionsFn((current) =>
						current.map((interaction, index) => {
							if (index === left) return current[right] ?? interaction;
							if (index === right) return current[left] ?? interaction;
							return interaction;
						}),
					);
				}}
				onRemoveFn={(index) => {
					const removed = entries[index].index;
					editInteractionsFn((current) =>
						current.filter((_interaction, candidate) => candidate !== removed),
					);
				}}
				onSelectedIndexChangeFn={(index) => {
					const current = latestRef.current;
					const selected = current.filter((interaction) => interaction.on === direction)[
						index
					];
					onSelectedIndexChangeFn(
						selected === undefined ? undefined : current.indexOf(selected),
					);
				}}
				focusRequest={
					focusRequest === undefined || invalidIndex < 0
						? undefined
						: {
								index: invalidIndex,
								attempt: focusRequest.attempt,
							}
				}
			>
				{(index) => (
					<InteractionField
						path={[
							"interactions",
							entries[index].index,
						]}
						interaction={entries[index].interaction}
						onChangeFn={(interaction) => {
							const changed = entries[index].index;
							editInteractionsFn((current) =>
								current.map((entry, candidate) =>
									candidate === changed ? interaction : entry,
								),
							);
						}}
					/>
				)}
			</InteractionCollectionSelector>
		</div>
	);
};
