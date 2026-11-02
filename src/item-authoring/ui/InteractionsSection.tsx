import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { InteractionOption } from "~/item-authoring/ui/InteractionOption";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";

import { Combine } from "lucide-react";
import { useStore } from "@tanstack/react-form";
import { StudioCapabilityStatus } from "~/studio-control/ui/StudioCapabilityStatus";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { InteractionDraftDefault } from "~/item-authoring/ui/InteractionDraftDefault";
import { InteractionField } from "~/item-authoring/ui/InteractionField";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";

const InteractionFields = ({
	initialSelectedIndex,
	invalidInteractionFocus,
	onChangeFn,
	targetItems,
	value,
}: {
	readonly initialSelectedIndex: number;
	readonly invalidInteractionFocus?: useStudioCollectionSelectorController.FocusRequest;
	readonly onChangeFn: (value: ProductionDraft.Interaction[] | undefined) => void;
	readonly targetItems: GameConfig["itemById"];
	readonly value: ProductionDraft.Interaction[] | undefined;
}) => {
	const project = useStudioProject();
	const { form } = useFormSession();
	const conditions = useStore(form.store, ({ values }) => values.conditions);
	const ruleSets = useStore(form.store, ({ values }) => values.ruleSets);
	const lines = useStore(form.store, ({ values }) => values.lines);
	const interactions = value ?? [];
	const freshInteractionFn = () => ({
		...structuredClone(InteractionDraftDefault),
		uid: RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx)),
	});
	const updateFn = (index: number, interaction: ProductionDraft.Interaction) => {
		const next = [
			...interactions,
		];
		next[index] = interaction;
		onChangeFn(next);
	};
	return (
		<div className="grid gap-[var(--ak-viewport-gap)]">
			{interactions.length === 0 ? (
				<StudioCapabilityStatus
					actionLabel="Enable"
					icon={Combine}
					onEnableFn={() =>
						onChangeFn([
							freshInteractionFn(),
						])
					}
					title="No Apply or Receive rules"
					summary="Define how this Item applies to a target or receives an incoming Item."
					size="large"
				/>
			) : (
				<>
					<StudioFormSectionDivider
						description={
							<Markdown>
								{
									"Each Apply or Receive rule binds two exact Items to weighted local Lines. Both configured branches must succeed atomically. Effects, removal and placement belong to ordinary Outcomes; an absent branch makes no change. First matching Apply wins before Receive. Apply Any shadows every Receive. Selected rejection never falls through. Changes start working after **Save**."
								}
							</Markdown>
						}
						title="Apply / Receive"
					/>
					<StudioCollectionSelector
						count={interactions.length}
						initialSelectedIndex={initialSelectedIndex}
						itemLabelFn={(index) =>
							`${interactions[index].on === "apply" ? "Apply" : "Receive"} ${index + 1} — ${readSelectorLabelFn(
								{
									selector: interactions[index].selector,
									items: targetItems,
								},
							)}`
						}
						renderItemContentFn={(index, label) => (
							<InteractionOption
								label={label}
								interaction={interactions[index]}
								items={targetItems}
							/>
						)}
						itemSearchTermsFn={(index) => [
							interactions[index].on,
							interactions[index].first,
						]}
						itemRelatedSearchTermsFn={(index) =>
							readCapabilityRelatedTermsFn(
								interactions[index],
								project.config,
								{
									conditions,
									ruleSets,
									lines,
								},
								targetItems,
							)
						}
						label="Apply / Receive"
						key={initialSelectedIndex}
						navigationCard
						onAddFn={() =>
							onChangeFn([
								...interactions,
								freshInteractionFn(),
							])
						}
						onRemoveFn={(index) => {
							const next = interactions.filter(
								(_interaction, candidate) => candidate !== index,
							);
							onChangeFn(next.length === 0 ? undefined : next);
						}}
						focusRequest={invalidInteractionFocus}
					>
						{(index) => (
							<InteractionField
								interaction={interactions[index]}
								onChangeFn={(interaction) => updateFn(index, interaction)}
							/>
						)}
					</StudioCollectionSelector>
				</>
			)}
		</div>
	);
};

export const InteractionsSection = () => {
	const { form, interactionIndex, project } = useFormSession();
	const interactions = useStore(form.store, (state) => state.values.interactions);
	const invalidInteractionFocus = useFormValidationFocus(interactions);
	return (
		<form.Subscribe selector={(state) => state.values.interactions}>
			{(interaction) => (
				<InteractionFields
					initialSelectedIndex={interactionIndex ?? 0}
					invalidInteractionFocus={invalidInteractionFocus}
					targetItems={project.config.itemById}
					value={interaction}
					onChangeFn={(next) => form.setFieldValue("interactions", next)}
				/>
			)}
		</form.Subscribe>
	);
};
