import { Markdown } from "~/ui/ui/Markdown";
import { Flame, LockKeyhole } from "lucide-react";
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
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";

interface InputsControlProps {
	readonly onChangeFn: (inputs: LineInputSchema.Type[]) => void;
	readonly value: ReadonlyArray<LineInputSchema.Type>;
}

/** Authors the material requirements consumed or reserved by a Production run. */
export const InputsControl = ({ onChangeFn, value }: InputsControlProps) => {
	const project = useStudioProject();
	const readItemLabelFn = useStudioItemOptionLabel();
	const { inputIndex } = useFormSession();
	const validationIssues = useFormValidationIssues(value);
	const issuesByInput = value.map((_input, index) =>
		readStudioFormValidationIssuesFn(validationIssues, [
			index,
		]),
	);
	const invalidInputFocus = useFormValidationFocus(value);
	const replaceAtFn = (index: number, input: LineInputSchema.Type) => {
		onChangeFn(
			value.map((current, currentIndex) => (currentIndex === index ? input : current)),
		);
	};
	const addInputFn = (input: LineInputSchema.Type) =>
		onChangeFn([
			...value,
			structuredClone(input),
		]);
	const addOptions: ActionMenuOption[] = [
		{
			id: "materials-consume",
			label: "Materials — Consume",
			description: "Consume delivered items when production finishes.",
			icon: <Flame className="size-5" />,
			onSelectFn: () => addInputFn(DraftDefaults.inputs.materials),
		},
		{
			id: "materials-reserve",
			label: "Materials — Reserve",
			description: "Hold delivered items, then return them.",
			icon: <LockKeyhole className="size-5" />,
			onSelectFn: () =>
				addInputFn({
					...DraftDefaults.inputs.materials,
					mode: "reserve",
				}),
		},
	];
	return (
		<section className="grid min-w-0 content-start gap-3">
			<StudioFormSectionDivider
				description={
					<Markdown>
						{
							"**Every input must be ready before the line starts.**\n\nAdd Materials for Items that must be delivered. Consumed materials disappear when the job finishes; reserved materials return afterward. Leave the list empty if the Line needs nothing. Timer reactions use Lines without inputs."
						}
					</Markdown>
				}
				title="Inputs"
				variant="secondary"
			/>
			<StudioCollectionSelector
				dataUi="StudioInputsCollection"
				initialSelectedIndex={inputIndex}
				key={inputIndex}
				count={value.length}
				itemLabelFn={(index) => {
					const input = value[index];
					return `Material input ${index + 1} · ${input.mode === "consume" ? "Consume" : "Reserve"} — ${readItemLabelFn(input.query.selector.itemUid, "No item selected")}`;
				}}
				itemSearchTermsFn={(index) => [
					value[index].query.selector.itemUid,
				]}
				label="Line inputs"
				renderItemContentFn={(index, label) => {
					const input = value[index];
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
									project.config.itemById.get(input.query.selector.itemUid)
										?.artwork.materialUid ?? ""
								}
							/>
						</StudioCollectionOption>
					);
				}}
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
						onChangeFn={(next) => replaceAtFn(index, next)}
					/>
				)}
			</StudioCollectionSelector>
		</section>
	);
};
