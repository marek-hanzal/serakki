import type { z } from "zod";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { Markdown } from "~studio/ui/ui/Markdown";
import { Flame } from "lucide-react";
import { useContext } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSelectorThumbnail } from "~studio/authoring-form/ui/StudioSelectorThumbnail";
import { StudioCollectionOption } from "~studio/studio-control/ui/StudioCollectionOption";
import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { InputControl } from "~studio/production-authoring/ui/InputControl";
import { DraftDefaults } from "~studio/production-authoring/ui/DraftDefaults";
import { readSelectorLabelFn } from "~studio/item-definition/fn/readSelectorLabelFn";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationIssuesFn } from "~studio/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

interface InputsControlProps {
	readonly onChangeFn: (inputs: z.infer<typeof LineInputSchema>[]) => void;
	readonly value: ReadonlyArray<z.infer<typeof LineInputSchema>>;
}

/** Authors the material cohort consumed atomically at Production start. */
export const InputsControl = ({ onChangeFn, value }: InputsControlProps) => {
	const panelWorkspace = useContext(StudioFormPanelsContext);
	const project = useStudioProject();
	const {
		selection: { inputIndex },
	} = useLineAuthoring();
	const validationIssues = useFormValidationIssues(value);
	const issuesByInput = value.map((_input, index) =>
		readStudioFormValidationIssuesFn(validationIssues, [
			index,
		]),
	);
	const invalidInputFocus = useFormValidationFocus(value);
	const replaceAtFn = (index: number, input: z.infer<typeof LineInputSchema>) => {
		onChangeFn(
			value.map((current, currentIndex) => (currentIndex === index ? input : current)),
		);
	};
	const addInputFn = (input: z.infer<typeof LineInputSchema>) =>
		onChangeFn([
			...value,
			structuredClone(input),
		]);
	return (
		<section className="grid min-w-0 content-start gap-3">
			<StudioFormSectionDivider
				description={
					<Markdown>
						{
							"**Every input must be ready before the Line starts.**\n\nMaterials are selected directly from the Board. A successful start permanently consumes the complete material cohort atomically at Job start. Consuming an Item also aborts its paid work without refund or result. Consumed items and their Inventories are gone; cancellation and blocked output do not refund or charge again.\n\nFor a reusable tool, use an ordinary query Rule instead of a material input. Available requires the tool only at start; Run while requires it at start and throughout work. Conditions do not claim tools: one matching tool may serve several Lines, including while busy. Production pauses while Run while fails and resumes with any matching replacement.\n\nLeave the list empty if the Line needs nothing."
						}
					</Markdown>
				}
				title="Inputs"
				variant="secondary"
			/>
			<StudioCollectionSelector
				dataUi="StudioInputsCollection"
				panel={
					panelWorkspace === undefined
						? undefined
						: {
								title: "Inputs",
								openLabel: "View inputs",
								openAction: "open line inputs",
								afterOpenButtonFn: (openFn) => (
									<StudioClearButton
										data-action="clear line inputs"
										disabled={value.length === 0}
										onClick={() => {
											if (openFn()) onChangeFn([]);
										}}
									/>
								),
								entryTitle: "Input",
								createLabel: "Create input",
							}
				}
				initialSelectedIndex={inputIndex}
				key={inputIndex}
				count={value.length}
				itemLabelFn={(index) =>
					`Material input ${index + 1} — ${readSelectorLabelFn({
						groups: project.config.groups,
						selector: value[index].query.selector,
						items: project.config.itemById,
					})}`
				}
				itemSearchTermsFn={(index) => [
					readSelectorLabelFn({
						groups: project.config.groups,
						selector: value[index].query.selector,
						items: project.config.itemById,
					}),
				]}
				label="Line inputs"
				renderItemContentFn={(index, label) => (
					<StudioCollectionOption
						label={label}
						icon={Flame}
						details={
							<span className="text-xs text-subtle">×{value[index].quantity}</span>
						}
					>
						<StudioSelectorThumbnail
							selector={value[index].query.selector}
							items={project.config.itemById}
						/>
					</StudioCollectionOption>
				)}
				onAddFn={() => addInputFn(DraftDefaults.inputs.materials)}
				onDuplicateFn={(index) =>
					onChangeFn([
						...value.slice(0, index + 1),
						structuredClone(value[index]),
						...value.slice(index + 1),
					])
				}
				onMoveFn={(from, to) =>
					onChangeFn(
						editStudioCollectionFn(value, {
							type: "move",
							from,
							to,
						}),
					)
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
