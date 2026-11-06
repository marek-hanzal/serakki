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

/** Both Lifetime editors bind the same action and use the ordinary Outcome and Line panels. */
export const LifetimeActionControl = ({
	value,
	onChangeFn,
}: {
	readonly value: ProductionDraft.Lifetime;
	readonly onChangeFn: (value: ProductionDraft.Lifetime) => void;
}) => {
	const authoring = useLineAuthoring();
	const panels = useContext(StudioFormPanelsContext);
	const issues = useFormValidationIssues(value);
	const [emptyMode, setEmptyModeFn] = useState<"lines" | "outputs">();
	const sequence = value.type === "sequence" ? value : undefined;
	const lines = value.type === "sequence" ? undefined : value.lines;
	const count = sequence?.outcome.length ?? lines?.length ?? 0;
	// The chooser is provisional. Only adding a row writes an action to the draft.
	const mode = match(value)
		.returnType<typeof emptyMode>()
		.with(
			{
				type: "sequence",
			},
			() => "outputs",
		)
		.when(
			() => count > 0,
			() => "lines",
		)
		.otherwise(() => emptyMode);
	const expiryLabel = "On expiry";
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
						description: "Run Outcomes in order when the timer ends.",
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
					onChangeFn({
						durationMs: value.durationMs,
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
					onChangeFn(
						outcome.length === 0
							? {
									durationMs: value.durationMs,
									lines: [],
								}
							: {
									type: "sequence",
									durationMs: value.durationMs,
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
						description="Run the Outcomes only when this Condition passes at expiry."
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
					title={mode === undefined ? expiryLabel : collectionTitle}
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
							data-action="open lifetime action"
							label={expiryLabel}
							summary={mode === undefined ? "Not configured" : summary}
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
