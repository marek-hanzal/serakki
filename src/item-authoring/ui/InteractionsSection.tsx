import { useStore } from "@tanstack/react-form";
import { Effect } from "effect";
import { Combine } from "lucide-react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { InteractionDraftDefault } from "~/item-authoring/ui/InteractionDraftDefault";
import { InteractionField } from "~/item-authoring/ui/InteractionField";
import { InteractionCollectionSelector } from "~/item-authoring/ui/InteractionCollectionSelector";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Status } from "~/ui/ui/Status";

/** Direction filters presentation; every edit still addresses the complete canonical collection. */
export const InteractionsSection = ({
	direction,
	onSelectedIndexChangeFn,
}: {
	readonly direction: InteractionSchema.Type["on"];
	readonly onSelectedIndexChangeFn: (index: number | undefined) => void;
}) => {
	const { form, interactionIndex } = useFormSession();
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
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioItemInteractionsForm"
		>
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
						selectedIndex={Math.max(
							0,
							entries.findIndex(({ index }) => index === interactionIndex),
						)}
						onAddFn={() =>
							form.setFieldValue("interactions", [
								...interactions,
								{
									...structuredClone(InteractionDraftDefault),
									on: direction,
									uid: RendererRuntime.runSync(
										Effect.flatMap(
											RuntimeIdentityFx,
											(identityFx) => identityFx,
										),
									),
								},
							])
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
								direction={direction}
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
			{entries.length === 0 ? (
				<Status
					icon={Combine}
					size="large"
					variant="flat"
					title={direction === "apply" ? "Add an Apply rule" : "Add a Receive rule"}
				/>
			) : null}
		</div>
	);
};
