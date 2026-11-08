import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { Markdown } from "~/ui/ui/Markdown";
import { Flame, Gauge } from "lucide-react";
import { match } from "ts-pattern";
import { useContext } from "react";
import type { ActionMenuOption } from "~/ui/type/ActionMenuOption";

import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioSelectorThumbnail } from "~/authoring-form/ui/StudioSelectorThumbnail";
import { StudioCollectionOption } from "~/studio-control/ui/StudioCollectionOption";
import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { InputControl } from "~/production-authoring/ui/InputControl";
import { CounterInputControl } from "~/production-authoring/ui/CounterInputControl";
import { readCounterInputPresentationFn } from "~/production-authoring/fn/readCounterInputPresentationFn";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { useLineAuthoringItems } from "~/production-authoring/ui/useLineAuthoringItems";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";

interface InputsControlProps {
	readonly onChangeFn: (inputs: LineInputSchema.Type[]) => void;
	readonly value: ReadonlyArray<LineInputSchema.Type>;
}

/** Authors material requirements and exact Counter costs committed by Production. */
export const InputsControl = ({ onChangeFn, value }: InputsControlProps) => {
	const panelWorkspace = useContext(StudioFormPanelsContext);
	const project = useStudioProject();
	const {
		selfItem: ownerItem,
		selection: { inputIndex },
	} = useLineAuthoring();
	const { selfSubjects } = useLineAuthoringItems();
	const selfItemUid = selfSubjects.length === 1 ? selfSubjects[0].uid : null;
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
			id: "materials",
			label: "Materials",
			description: "Consume matching Item instances as ingredients.",
			icon: <Flame className="size-5" />,
			onSelectFn: () => addInputFn(DraftDefaults.inputs.materials),
		},
		{
			id: "counter",
			label: "Counter cost",
			description: "Pay a fixed amount from Self when the Line starts.",
			icon: <Gauge className="size-5" />,
			onSelectFn: () => addInputFn(DraftDefaults.inputs.counter),
		},
	];
	return (
		<section className="grid min-w-0 content-start gap-3">
			<StudioFormSectionDivider
				description={
					<Markdown>
						{
							"**Every input must be ready before the Line starts.**\n\nMaterials are selected directly from the Board. A successful start pays Counter costs and permanently consumes the complete material cohort atomically at Job start. Consuming an Item also aborts its paid work without refund or result. Consumed items and their Inventories are gone; cancellation and blocked output do not refund or charge again.\n\nFor a reusable tool, use an ordinary query Rule instead of a material input. Available requires the tool only at start; Run while requires it at start and throughout work. Conditions do not claim tools: one matching tool may serve several Lines, including while busy. Production pauses while Run while fails and resumes with any matching replacement.\n\nLeave the list empty if the Line needs nothing."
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
				itemLabelFn={(index) => {
					const input = value[index];
					return match(input)
						.with(
							{
								type: "materials",
							},
							(material) =>
								`Material input ${index + 1} — ${readSelectorLabelFn({
									selector: material.query.selector,
									items: project.config.itemById,
								})}`,
						)
						.with(
							{
								type: "counter",
							},
							(counter) =>
								`Counter input ${index + 1} — ${
									readCounterInputPresentationFn({
										selfItemUid,
										input: counter,
										ownerItem,
										items: project.config.itemById,
									}).label
								}`,
						)
						.exhaustive();
				}}
				itemSearchTermsFn={(index) =>
					match(value[index])
						.with(
							{
								type: "materials",
							},
							({ query }) => [
								readSelectorLabelFn({
									selector: query.selector,
									items: project.config.itemById,
								}),
							],
						)
						.with(
							{
								type: "counter",
							},
							(input) =>
								readCounterInputPresentationFn({
									selfItemUid,
									input,
									ownerItem,
									items: project.config.itemById,
								}).searchTerms,
						)
						.exhaustive()
				}
				label="Line inputs"
				renderItemContentFn={(index, label) => {
					const input = value[index];
					return match(input)
						.with(
							{
								type: "materials",
							},
							(material) => (
								<StudioCollectionOption
									label={label}
									icon={Flame}
									details={
										<span className="text-xs text-subtle">
											×{material.quantity}
										</span>
									}
								>
									<StudioSelectorThumbnail
										selector={material.query.selector}
										items={project.config.itemById}
									/>
								</StudioCollectionOption>
							),
						)
						.with(
							{
								type: "counter",
							},
							(counter) => {
								const presentation = readCounterInputPresentationFn({
									selfItemUid,
									input: counter,
									ownerItem,
									items: project.config.itemById,
								});
								return (
									<StudioCollectionOption
										label={label}
										icon={Gauge}
										details={
											<span className="text-xs text-subtle">
												Paid at start
											</span>
										}
									>
										<span className="min-w-0 truncate text-xs text-subtle">
											{presentation.payerLabel}
										</span>
									</StudioCollectionOption>
								);
							},
						)
						.exhaustive();
				}}
				addOptions={addOptions}
				addChoiceTitle="Add an Input"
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
				{(index) =>
					match(value[index])
						.with(
							{
								type: "materials",
							},
							(input) => (
								<InputControl
									input={input}
									issues={issuesByInput[index]}
									onChangeFn={(next) => replaceAtFn(index, next)}
								/>
							),
						)
						.with(
							{
								type: "counter",
							},
							(input) => (
								<CounterInputControl
									input={input}
									issues={issuesByInput[index]}
									onChangeFn={(next) => replaceAtFn(index, next)}
								/>
							),
						)
						.exhaustive()
				}
			</StudioCollectionSelector>
		</section>
	);
};
