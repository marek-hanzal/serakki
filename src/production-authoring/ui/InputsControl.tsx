import { Markdown } from "~/ui/ui/Markdown";
import { match } from "ts-pattern";
import { Flame, LockKeyhole, Crosshair, LocateFixed } from "lucide-react";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { InputControl } from "~/production-authoring/ui/InputControl";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { useStudioItemOptionLabel } from "~/authoring-form/ui/useStudioItemOptionLabel";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useStore } from "@tanstack/react-form";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";

import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";

interface InputsControlProps {
	readonly allowMaterials?: boolean;
	readonly onChangeFn: (inputs: LineInputSchema.Type[]) => void;
	readonly value: ReadonlyArray<LineInputSchema.Type>;
}

/** Assembles immediate input requirements, optionally including Line-owned materials. */
export const InputsControl = ({ allowMaterials = true, onChangeFn, value }: InputsControlProps) => {
	const project = useStudioProject();
	const readItemLabelFn = useStudioItemOptionLabel();
	const { form, itemUid, inputIndex } = useFormSession();
	const selfUnitsEnabled = useStore(form.store, (state) => state.values.units !== undefined);
	const validationIssues = useFormValidationIssues(value);
	const issuesByInput = value.map((_input, index) =>
		readStudioFormValidationIssuesFn(validationIssues, [
			index,
		]),
	);
	const invalidInputFocus = useFormValidationFocus(value);
	const replaceAtFn = (index: number, input: LineInputSchema.Type) => {
		const next = value.map((current, currentIndex) =>
			currentIndex === index ? input : current,
		);
		onChangeFn(next);
	};
	const addInputFn = (input: LineInputSchema.Type) =>
		onChangeFn([
			...value,
			structuredClone(input),
		]);
	const addOptions: ActionMenuOption[] = [
		...(allowMaterials
			? [
					{
						id: "materials-consume",
						label: `Materials — Consume`,
						description: "Consume delivered items when production finishes.",
						icon: <Flame className="size-5" />,
						onSelectFn: () => addInputFn(DraftDefaults.inputs.materials),
					},
					{
						id: "materials-reserve",
						label: `Materials — Reserve`,
						description: "Hold delivered items, then return them.",
						icon: <LockKeyhole className="size-5" />,
						onSelectFn: () =>
							addInputFn({
								...DraftDefaults.inputs.materials,
								mode: "reserve",
							}),
					},
				]
			: []),
		{
			id: "units-target",
			label: `Units — Target`,
			description: "Spend units from a matching Board item.",
			icon: <Crosshair className="size-5" />,
			onSelectFn: () => addInputFn(DraftDefaults.inputs.units),
		},
		{
			id: "units-self",
			label: `Units — Self`,
			description: selfUnitsEnabled
				? "Spend this item's own units."
				: "Enable Units on this item before selecting Self.",
			icon: <LocateFixed className="size-5" />,
			disabled: !selfUnitsEnabled,
			onSelectFn: () =>
				addInputFn({
					...DraftDefaults.inputs.units,
					units: {
						...DraftDefaults.inputs.units.units,
						from: "self",
					},
					query: {
						distance: "self",
						selector: {
							type: "item",
							itemUid,
						},
					},
				}),
		},
	];
	return (
		<section className="grid min-w-0 content-start gap-3">
			<StudioFormSectionDivider
				description={
					allowMaterials ? (
						<Markdown>
							{
								"**Every input must be ready before the line starts.**\n\nAdd Materials for Items that must be delivered, or Units for a cost paid by this Item or another Item on the Board. Leave the list empty if the job needs nothing.\n"
							}
						</Markdown>
					) : (
						<Markdown>
							{
								"**Every requirement must be ready before the job starts.**\n\n**Units** spends Units from this Item or a matching Board Item. Leave the list empty if the job needs nothing. This kind of job cannot collect delivered Materials.\n"
							}
						</Markdown>
					)
				}
				title="Inputs"
				variant="secondary"
			/>
			<StudioCollectionSelector
				dataUi="StudioInputsCollection"
				initialSelectedIndex={inputIndex}
				key={inputIndex}
				count={value.length}
				itemLabelFn={(index) =>
					match(value[index])
						.with(
							{
								type: "materials",
							},
							(input) =>
								`Material input ${index + 1} · ${input.mode === "consume" ? "Consume" : "Reserve"} — ${readItemLabelFn(
									input.query.selector.itemUid,
									"No item selected",
								)}`,
						)
						.with(
							{
								type: "units",
								units: {
									from: "self",
								},
							},
							() => `Self-paid units input ${index + 1}`,
						)
						.with(
							{
								type: "units",
							},
							(input) =>
								`Units input ${index + 1} — ${readItemLabelFn(
									input.query.selector.itemUid,
									"No item selected",
								)}`,
						)
						.exhaustive()
				}
				itemSearchTermsFn={(index) =>
					match(value[index])
						.with(
							{
								type: "materials",
							},
							(input) => [
								input.query.selector.itemUid,
							],
						)
						.with(
							{
								type: "units",
							},
							(input) => {
								const itemUid = input.query.selector.itemUid;
								if (itemUid.length === 0) return [];
								return [
									itemUid,
									readItemLabelFn(itemUid, ""),
								];
							},
						)
						.exhaustive()
				}
				label={allowMaterials ? "Line inputs" : "Inputs"}
				renderItemContentFn={(index, label) =>
					match(value[index])
						.with(
							{
								type: "materials",
							},
							(input) => {
								const { min, max } = input.quantity;
								return (
									<StudioCollectionOption
										label={label}
										details={
											<span className="text-xs text-subtle">
												{min === max ? `×${min}` : `×${min}–${max ?? "∞"}`}
												{" · "}
												{input.mode === "consume" ? "Consume" : "Reserve"}
											</span>
										}
									>
										<StudioItemThumbnail
											size="md"
											className="rounded-md"
											materialUid={
												project.config.itemById.get(
													input.query.selector.itemUid,
												)?.artwork.materialUid ?? ""
											}
										/>
									</StudioCollectionOption>
								);
							},
						)
						.with(
							{
								type: "units",
							},
							(input) => {
								const units = input.units;
								const itemUid = input.query.selector.itemUid;
								return (
									<StudioCollectionOption
										label={label}
										details={
											<span className="text-xs text-subtle">
												{units.from === "self" ? "Self" : "Target"}
												{units.from === "target"
													? ` · ${BoardDistancePresentation[input.query.distance].label}`
													: null}
												{" · "}
												Cost: {units.cost}
											</span>
										}
									>
										{itemUid.length === 0 ? null : (
											<StudioItemThumbnail
												className="rounded-md"
												materialUid={
													project.config.itemById.get(itemUid)?.artwork
														.materialUid ?? ""
												}
												size="md"
											/>
										)}
									</StudioCollectionOption>
								);
							},
						)
						.exhaustive()
				}
				addOptions={addOptions}
				onDuplicateFn={(index) =>
					onChangeFn([
						...value.slice(0, index + 1),
						structuredClone(value[index]),
						...value.slice(index + 1),
					])
				}
				onRemoveFn={(index) =>
					onChangeFn(value.filter((_current, currentIndex) => currentIndex !== index))
				}
				focusRequest={invalidInputFocus}
			>
				{(index) => (
					<InputControl
						input={value[index]}
						issues={issuesByInput[index]}
						selfUnitsEnabled={selfUnitsEnabled}
						onChangeFn={(next) => replaceAtFn(index, next)}
					/>
				)}
			</StudioCollectionSelector>
		</section>
	);
};
