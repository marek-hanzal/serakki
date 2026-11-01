import { Effect } from "effect";
import { match } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Markdown } from "~/ui/ui/Markdown";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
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
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";

const MergeFields = ({
	initialSelectedIndex,
	invalidMergeFocus,
	onChangeFn,
	targetItems,
	value,
}: {
	readonly initialSelectedIndex: number;
	readonly invalidMergeFocus?: useStudioCollectionSelectorController.FocusRequest;
	readonly onChangeFn: (value: ProductionDraft.Merge[] | undefined) => void;
	readonly targetItems: GameConfig["itemById"];
	readonly value: ProductionDraft.Merge[] | undefined;
}) => {
	const project = useStudioProject();
	const { form } = useFormSession();
	const conditions = useStore(form.store, ({ values }) => values.conditions);
	const ruleSets = useStore(form.store, ({ values }) => values.ruleSets);
	const lines = useStore(form.store, ({ values }) => values.lines);
	const merges = value ?? [];
	const freshMergeFn = () => ({
		...structuredClone(MergeDraftDefault),
		uid: RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx)),
	});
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
							freshMergeFn(),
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
									"Each Merge binds two exact Items to weighted local Lines. Both configured branches must succeed atomically. Effects, removal and placement belong to ordinary Outcomes; an absent branch makes no change. Direction matters. Changes start working after **Save**."
								}
							</Markdown>
						}
						title="Merges"
					/>
					<StudioCollectionSelector
						count={merges.length}
						initialSelectedIndex={initialSelectedIndex}
						itemLabelFn={(index) =>
							match(merges[index])
								.with(
									{
										on: "received",
									},
									() => "When receiving",
								)
								.with(
									{
										on: "dragged",
									},
									({ target }) =>
										`Merge ${index + 1} — ${readSelectorLabelFn({
											selector: target,
											items: targetItems,
										})}`,
								)
								.exhaustive()
						}
						renderItemContentFn={(index, label) => (
							<MergeOption
								label={label}
								merge={merges[index]}
								items={targetItems}
							/>
						)}
						itemSearchTermsFn={(index) => [
							merges[index].on,
							merges[index].first,
						]}
						itemRelatedSearchTermsFn={(index) =>
							readCapabilityRelatedTermsFn(
								merges[index],
								project.config,
								{
									conditions,
									ruleSets,
									lines,
								},
								targetItems,
							)
						}
						label="Merges"
						key={initialSelectedIndex}
						navigationCard
						onAddFn={() =>
							onChangeFn([
								...merges,
								freshMergeFn(),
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
							/>
						)}
					</StudioCollectionSelector>
				</>
			)}
		</div>
	);
};

export const MergesSection = () => {
	const { form, mergeIndex, project } = useFormSession();
	const merges = useStore(form.store, (state) => state.values.merge);
	const invalidMergeFocus = useFormValidationFocus(merges);
	return (
		<form.Subscribe selector={(state) => state.values.merge}>
			{(merge) => (
				<MergeFields
					initialSelectedIndex={mergeIndex ?? 0}
					invalidMergeFocus={invalidMergeFocus}
					targetItems={project.config.itemById}
					value={merge}
					onChangeFn={(next) => form.setFieldValue("merge", next)}
				/>
			)}
		</form.Subscribe>
	);
};
