import { useContext, useMemo, useState } from "react";
import { Sparkles, Workflow } from "lucide-react";
import { match } from "ts-pattern";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioAddChoiceOptions } from "~/studio-control/ui/StudioAddChoiceOptions";
import { StudioClearButton } from "~/studio-control/ui/StudioClearButton";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormDetailPanel } from "~/studio-control/ui/StudioFormDetailPanel";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioPanelOpenButton } from "~/studio-control/ui/StudioPanelOpenButton";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { LineAuthoringContext } from "./LineAuthoringContext";
import { OutcomeList } from "./OutcomeList";
import { useLineAuthoring } from "./useLineAuthoring";
import { WeightedLinesControl } from "./WeightedLinesControl";

interface Props {
	readonly label: string;
	readonly openAction: string;
	readonly outcomesDescription: string;
	readonly availableDescription: string;
	readonly value: ProductionDraft.ImmediateAction | undefined;
	readonly error?: string;
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (action: ProductionDraft.ImmediateAction | undefined) => void;
	readonly directOwnerIsSelf?: boolean;
	readonly emptyPoolRejects?: boolean;
	readonly lineName?: string;
}

/** The provisional choice becomes authored only when the first entry is added. */
export const ImmediateActionControl = ({
	label,
	openAction,
	outcomesDescription,
	availableDescription,
	value,
	error,
	initialOutcomeIndex,
	onChangeFn,
	directOwnerIsSelf = false,
	emptyPoolRejects = false,
	lineName,
}: Props) => {
	const authoring = useLineAuthoring();
	const panels = useContext(StudioFormPanelsContext);
	const issues = useFormValidationIssues(value);
	const [emptyMode, setEmptyModeFn] = useState<"lines" | "outputs">();
	const lines = Array.isArray(value) ? value : undefined;
	const sequence = Array.isArray(value) ? undefined : value;
	const count = sequence?.outcome.length ?? lines?.length ?? 0;
	const authoredMode = match(value)
		.returnType<typeof emptyMode>()
		.with(
			{
				type: "sequence",
			},
			() => "outputs",
		)
		.when(
			() => count > 0 || (emptyPoolRejects && lines !== undefined),
			() => "lines",
		)
		.otherwise(() => undefined);
	const mode = authoredMode ?? emptyMode;
	const entryLabel = mode === "outputs" ? "Outcome" : "Line";
	const collectionTitle = `${entryLabel}s`;
	const countSummary =
		count === 0 ? collectionTitle : `${count} ${count === 1 ? entryLabel : collectionTitle}`;
	const focus = useFormValidationFocus(sequence?.outcome ?? lines);
	const directAuthoring = useMemo(
		() => ({
			...authoring,
			ownerIsSelf: directOwnerIsSelf,
		}),
		[
			authoring,
			directOwnerIsSelf,
		],
	);
	const collection = match(mode)
		.with(undefined, () => (
			<StudioAddChoiceOptions
				focusShortcuts
				options={[
					{
						id: "lines",
						label: "Lines",
						description: "Choose a Line by weight. Lines can have inputs.",
						icon: <Workflow className="size-5" />,
						onSelectFn: () => setEmptyModeFn("lines"),
					},
					{
						id: "outputs",
						label: "Outputs",
						description: outcomesDescription,
						icon: <Sparkles className="size-5" />,
						onSelectFn: () => setEmptyModeFn("outputs"),
					},
				]}
				onChooseFn={(option) => option.onSelectFn()}
			/>
		))
		.with("lines", () => (
			<WeightedLinesControl
				inline
				name={lineName}
				value={lines}
				error={readStudioFormValidationErrorFn(issues)}
				onChangeFn={(lines) => {
					setEmptyModeFn(undefined);
					onChangeFn(lines.length === 0 ? undefined : lines);
				}}
			/>
		))
		.with("outputs", () => (
			<OutcomeList
				inline
				allowLock={false}
				value={sequence?.outcome ?? []}
				initialOutcomeIndex={initialOutcomeIndex}
				onChangeFn={(outcome) => {
					setEmptyModeFn(undefined);
					onChangeFn(
						outcome.length === 0
							? undefined
							: {
									type: "sequence",
									available: sequence?.available,
									outcome,
								},
					);
				}}
			/>
		))
		.exhaustive();
	return (
		<LineAuthoringContext value={mode === "outputs" ? directAuthoring : authoring}>
			{sequence === undefined ? null : (
				<StudioFormCard>
					<ConditionControl
						label="Available"
						optional
						value={sequence.available}
						error={readStudioFormValidationErrorFn(issues, "available")}
						description={availableDescription}
						onChangeFn={(available) =>
							onChangeFn({
								...sequence,
								available,
							})
						}
					/>
				</StudioFormCard>
			)}
			{panels === undefined ? (
				collection
			) : (
				<StudioFormDetailPanel
					title={mode === undefined ? label : collectionTitle}
					icon={mode === "outputs" ? Sparkles : Workflow}
					selectionKey={mode ?? "choose"}
					initialOpen={
						sequence === undefined
							? lines?.some(({ uid }) => uid === authoring.selection.lineUid)
							: initialOutcomeIndex !== undefined
					}
					focusAttempt={focus?.attempt}
					fill
					showHeading={mode === undefined}
					triggerFn={(openFn) => {
						const trigger = (
							<StudioPanelOpenButton
								data-action={openAction}
								label={label}
								summary={
									authoredMode === undefined ? "Not configured" : countSummary
								}
								onOpenFn={() => {
									if (openFn()) setEmptyModeFn(undefined);
								}}
							/>
						);
						if (error !== undefined)
							return (
								<StudioValueField
									as="div"
									label={label}
									labelVisible={false}
									error={error}
								>
									{trigger}
								</StudioValueField>
							);
						return emptyPoolRejects && lines?.length === 0 ? (
							<div className="grid min-w-0 grid-cols-[1fr_auto] items-start gap-2">
								{trigger}
								<StudioClearButton
									data-action={`clear empty ${label.toLowerCase()}`}
									title="Clear empty branch"
									onClick={() => onChangeFn(undefined)}
								/>
							</div>
						) : (
							trigger
						);
					}}
				>
					{() => collection}
				</StudioFormDetailPanel>
			)}
		</LineAuthoringContext>
	);
};
