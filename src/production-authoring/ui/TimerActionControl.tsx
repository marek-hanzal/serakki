import { useContext, useMemo, useState } from "react";
import { Sparkles, Workflow } from "lucide-react";
import { match } from "ts-pattern";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioAddChoiceOptions } from "~/studio-control/ui/StudioAddChoiceOptions";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormDetailPanel } from "~/studio-control/ui/StudioFormDetailPanel";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { StudioPanelOpenButton } from "~/studio-control/ui/StudioPanelOpenButton";
import { LineAuthoringContext } from "./LineAuthoringContext";
import { OutcomeList } from "./OutcomeList";
import { useLineAuthoring } from "./useLineAuthoring";
import { WeightedLinesControl } from "./WeightedLinesControl";

type Props =
	| {
			readonly kind: "interval";
			readonly value: ProductionDraft.Interval;
			readonly onChangeFn: (value: ProductionDraft.Interval) => void;
	  }
	| {
			readonly kind: "lifetime";
			readonly value: ProductionDraft.Lifetime;
			readonly onChangeFn: (value: ProductionDraft.Lifetime) => void;
	  };

/** Item and Space timers choose an action using the ordinary Outcome and Line panels. */
export const TimerActionControl = (props: Props) => {
	const { kind, value } = props;
	const authoring = useLineAuthoring();
	const panels = useContext(StudioFormPanelsContext);
	const issues = useFormValidationIssues(value);
	const [emptyMode, setEmptyModeFn] = useState<"lines" | "outputs">();
	// The chooser is provisional. Only adding a row writes an action to the draft.
	const { sequence, lines, authoredMode } = match(value)
		.with(
			{
				type: "sequence",
			},
			(sequence) => ({
				sequence,
				lines: undefined,
				authoredMode: "outputs" as const,
			}),
		)
		.otherwise(({ lines }) => ({
			sequence: undefined,
			lines,
			authoredMode: lines?.length ? ("lines" as const) : undefined,
		}));
	const count = sequence?.outcome.length ?? lines?.length ?? 0;
	const mode = authoredMode ?? emptyMode;
	const eventLabel = kind === "interval" ? "On pulse" : "On expiry";
	const entryLabel = mode === "outputs" ? "Outcome" : "Line";
	const collectionTitle = `${entryLabel}s`;
	const countLabel = count === 1 ? entryLabel : collectionTitle;
	const summary = count === 0 ? collectionTitle : `${count} ${countLabel}`;
	const focus = useFormValidationFocus(sequence?.outcome ?? lines);
	const directAuthoring = useMemo(
		() => ({
			...authoring,
			ownerIsSelf: true,
		}),
		[
			authoring,
		],
	);
	const changeActionFn = (action: ProductionDraft.TimerAction) =>
		match(props)
			.with(
				{
					kind: "interval",
				},
				({ value, onChangeFn }) =>
					onChangeFn({
						...action,
						intervalMs: value.intervalMs,
					}),
			)
			.with(
				{
					kind: "lifetime",
				},
				({ value, onChangeFn }) =>
					onChangeFn({
						...action,
						durationMs: value.durationMs,
					}),
			)
			.exhaustive();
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
						description:
							kind === "interval"
								? "Run Outcomes in order on each pulse."
								: "Run Outcomes in order when the timer ends.",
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
				value={lines}
				error={readStudioFormValidationErrorFn(issues, "lines")}
				onChangeFn={(lines) => {
					setEmptyModeFn(undefined);
					changeActionFn({
						lines,
					});
				}}
			/>
		))
		.with("outputs", () => (
			<OutcomeList
				inline
				allowLock={false}
				value={sequence?.outcome ?? []}
				initialOutcomeIndex={authoring.selection.outcomeIndex}
				onChangeFn={(outcome) => {
					setEmptyModeFn(undefined);
					changeActionFn(
						outcome.length === 0
							? {
									lines: [],
								}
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
						description={
							kind === "interval"
								? "On each pulse, run the Outcomes only if this Condition passes."
								: "Run the Outcomes only when this Condition passes at expiry."
						}
						onChangeFn={(available) =>
							changeActionFn({
								type: "sequence",
								outcome: sequence.outcome,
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
					title={mode === undefined ? eventLabel : collectionTitle}
					icon={mode === "outputs" ? Sparkles : Workflow}
					selectionKey={mode ?? "choose"}
					initialOpen={
						sequence === undefined
							? lines?.some(({ uid }) => uid === authoring.selection.lineUid)
							: authoring.selection.outcomeIndex !== undefined
					}
					focusAttempt={focus?.attempt}
					fill
					showHeading={mode === undefined}
					triggerFn={(openFn) => (
						<StudioPanelOpenButton
							data-action={`open ${kind} action`}
							label={eventLabel}
							summary={authoredMode === undefined ? "Not configured" : summary}
							onOpenFn={() => {
								if (openFn()) setEmptyModeFn(undefined);
							}}
						/>
					)}
				>
					{() => collection}
				</StudioFormDetailPanel>
			)}
		</LineAuthoringContext>
	);
};
