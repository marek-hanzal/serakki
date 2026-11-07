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
import { OutcomeControl } from "./OutcomeControl";
import { OutcomeList } from "./OutcomeList";
import { useLineAuthoring } from "./useLineAuthoring";
import { WeightedLinesControl } from "./WeightedLinesControl";

interface SharedProps {
	readonly label: string;
	readonly openAction: string;
	readonly outcomesDescription: string;
	readonly availableDescription: string;
	readonly error?: string;
	readonly initialOutcomeIndex?: number;
	readonly directOwnerIsSelf?: boolean;
	readonly emptyPoolRejects?: boolean;
	readonly lineName?: string;
}

type Props = SharedProps &
	(
		| {
				readonly allowRolls: true;
				readonly value: ProductionDraft.IntervalAction | undefined;
				readonly onChangeFn: (action: ProductionDraft.IntervalAction | undefined) => void;
		  }
		| {
				readonly allowRolls?: false;
				readonly value: ProductionDraft.ImmediateAction | undefined;
				readonly onChangeFn: (action: ProductionDraft.ImmediateAction | undefined) => void;
		  }
	);

const readPlanEntriesFn = (plan: ProductionDraft.OutcomeTable | undefined) =>
	match(plan)
		.with(
			{
				type: "sequence",
			},
			({ outcome }) => outcome,
		)
		.with(
			{
				type: "roll",
			},
			({ roll }) => roll,
		)
		.with(
			{
				type: "roll-set",
			},
			({ sets }) => sets,
		)
		.otherwise(() => undefined);

/** The provisional choice becomes authored only when the first entry is added. */
export const ImmediateActionControl = (props: Props) => {
	const {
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
	} = props;
	const authoring = useLineAuthoring();
	const panels = useContext(StudioFormPanelsContext);
	const issues = useFormValidationIssues(value);
	const [emptyMode, setEmptyModeFn] = useState<"lines" | "outputs">();
	const [emptyPlan, setEmptyPlanFn] = useState<ProductionDraft.OutcomeTable>();
	const lines = Array.isArray(value) ? value : undefined;
	const direct = Array.isArray(value) ? undefined : value;
	const sequence = direct?.type === "sequence" ? direct : undefined;
	const hasLines = (lines?.length ?? 0) > 0 || (emptyPoolRejects && lines !== undefined);
	const linesMode = hasLines ? "lines" : undefined;
	const authoredMode = direct === undefined ? linesMode : "outputs";
	const mode = authoredMode ?? emptyMode;
	const entryLabel = mode === "outputs" ? "Outcome" : "Line";
	const collectionTitle = `${entryLabel}s`;
	const entries = readPlanEntriesFn(direct) ?? lines;
	const countNoun = match(direct?.type)
		.with("roll", () => "Roll")
		.with("roll-set", () => "Weighted set")
		.otherwise(() => entryLabel);
	const countSummary = formatCountFn(entries?.length ?? 0, countNoun);
	const focus = useFormValidationFocus(entries);
	const directAuthoring = useMemo(
		() => ({
			...authoring,
			ownerIsSelf: directOwnerIsSelf,
			allowsLockOutcome: false,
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
		.with("outputs", () =>
			props.allowRolls === true ? (
				<OutcomeControl
					inline
					value={direct ?? emptyPlan}
					onChangeFn={(plan) => {
						const hasEntries = (readPlanEntriesFn(plan)?.length ?? 0) > 0;
						if (direct === undefined && !hasEntries) {
							setEmptyPlanFn(plan);
							return;
						}
						setEmptyModeFn(undefined);
						setEmptyPlanFn(undefined);
						props.onChangeFn(
							!hasEntries || plan === undefined
								? undefined
								: {
										...plan,
										available: direct?.available,
									},
						);
					}}
				/>
			) : (
				<OutcomeList
					inline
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
			),
		)
		.exhaustive();
	return (
		<LineAuthoringContext value={mode === "outputs" ? directAuthoring : authoring}>
			{direct === undefined ? null : (
				<StudioFormCard>
					<ConditionControl
						label="Available"
						optional
						value={direct.available}
						error={readStudioFormValidationErrorFn(issues, "available")}
						description={availableDescription}
						onChangeFn={(available) => {
							if (props.allowRolls === true)
								props.onChangeFn({
									...direct,
									available,
								});
							else if (sequence !== undefined)
								props.onChangeFn({
									...sequence,
									available,
								});
						}}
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
						direct === undefined
							? lines?.some(({ uid }) => uid === authoring.selection.lineUid)
							: initialOutcomeIndex !== undefined ||
								authoring.selection.outcomeSetIndex !== undefined ||
								authoring.selection.outcomeRollIndex !== undefined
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
									if (openFn()) {
										setEmptyModeFn(undefined);
										setEmptyPlanFn(undefined);
									}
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

const formatCountFn = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
