import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { Markdown } from "~/ui/ui/Markdown";
import { Flame, Gauge, LockKeyhole } from "lucide-react";
import { match } from "ts-pattern";
import { useContext, useState } from "react";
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
		lineUid,
		selection: { inputIndex },
	} = useLineAuthoring();
	const { selfSubjects } = useLineAuthoringItems();
	// One preview namespace labels this Line's Self costs; it never enters saved targets.
	const [selfPreview, setSelfPreviewFn] = useState<{
		readonly ownerUid: string | undefined;
		readonly lineUid: string | undefined;
		readonly itemUid: string;
	}>();
	const inferredSelfItemUid = selfSubjects.length === 1 ? selfSubjects[0].uid : null;
	const selfItemUid =
		selfPreview?.ownerUid === ownerItem?.uid && selfPreview?.lineUid === lineUid
			? (selfPreview?.itemUid ?? null)
			: inferredSelfItemUid;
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
			description: "Consume matching Item instances as ingredients.",
			icon: <Flame className="size-5" />,
			onSelectFn: () => addInputFn(DraftDefaults.inputs.materials),
		},
		{
			id: "materials-reserve",
			label: "Materials — Reserve",
			description: "Require matching Item instances as ingredients without consuming them.",
			icon: <LockKeyhole className="size-5" />,
			onSelectFn: () =>
				addInputFn({
					...DraftDefaults.inputs.materials,
					mode: "reserve",
				}),
		},
		{
			id: "counter",
			label: "Counter cost",
			description: "Pay a fixed amount from one Item when the Line starts.",
			icon: <Gauge className="size-5" />,
			onSelectFn: () =>
				addInputFn(
					ownerItem === undefined
						? {
								...DraftDefaults.inputs.counter,
								target: {
									type: "query",
									itemUid: "",
									distance: "any",
								},
							}
						: DraftDefaults.inputs.counter,
				),
		},
	];
	return (
		<section className="grid min-w-0 content-start gap-3">
			<StudioFormSectionDivider
				description={
					<Markdown>
						{
							"**Every input must be ready before the Line starts.**\n\nProduction delivers materials before starting a Job. Consume permanently removes them and their owned state at start; they no longer age or count in Conditions. Reserve keeps the same live materials during work and returns them afterward. Queueing checks Counter affordability without paying or reserving a balance. A started Job pays once, and cancellation does not refund it.\n\nA Reaction takes matching materials directly from the Board. Consume spends them immediately; Reserve checks their presence and leaves them in place. Counter costs and Outcomes belong to the same attempt: a blocked result spends nothing. A missing input leaves the Reaction waiting; it tries again on a later tick while its Condition remains true.\n\nLeave the list empty if the Line needs nothing. Item and Space Interval/Lifetime select ready inputs directly from the physical Board and pay them with Outcomes. Missing inputs skip an Interval pulse or consume the one Lifetime event. Reserve checks presence without holding material."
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
								`Material input ${index + 1} · ${material.mode === "consume" ? "Consume" : "Reserve"} — ${readSelectorLabelFn(
									{
										selector: material.query.selector,
										items: project.config.itemById,
									},
								)}`,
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
									icon={material.mode === "consume" ? Flame : LockKeyhole}
									details={
										<span className="text-xs text-subtle">
											×{material.quantity}
											{" · "}
											{material.mode === "consume" ? "Consume" : "Reserve"}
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
									selfItemUid={selfItemUid}
									onSelfItemUidChangeFn={(itemUid) =>
										setSelfPreviewFn({
											ownerUid: ownerItem?.uid,
											lineUid,
											itemUid,
										})
									}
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
