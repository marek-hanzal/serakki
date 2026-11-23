// long-file: 282 lines; one Outcome plan control: the plan type choice, the sequence/roll/set bodies and the detail-panel trigger share Props, line selection and validation issues.
import { readFormValuePathFn } from "~studio/item-authoring/fn/readFormValuePathFn";
import { useContext } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Dice5, Layers, Sparkles } from "lucide-react";
import { match } from "ts-pattern";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { OutcomeSetsControl } from "~studio/production-authoring/ui/OutcomeSetsControl";
import { RollList } from "~studio/production-authoring/ui/RollList";
import { OutcomeList } from "~studio/production-authoring/ui/OutcomeList";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { StudioPanelControls } from "~studio/studio-control/ui/StudioPanelControls";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";

type PlanType = ProductionDraft.OutcomeTable["type"];

type Props = {
	readonly initialOpen?: boolean;
} & (
	| {
			readonly optional?: false;
			readonly value: ProductionDraft.OutcomeTable;
			readonly onChangeFn: (value: ProductionDraft.OutcomeTable) => void;
	  }
	| {
			/** The owner may have no plan; Clear removes it. */
			readonly optional: true;
			readonly value: ProductionDraft.OutcomeTable | undefined;
			readonly onChangeFn: (value: ProductionDraft.OutcomeTable | undefined) => void;
	  }
);

const planTypes = [
	{
		value: "sequence",
		label: "Direct outcomes",
		icon: Sparkles,
		description: "Apply these outcomes in order, without a chance check.",
	},
	{
		value: "roll",
		label: "Rolls",
		icon: Dice5,
		description: "Check each roll and apply its results.",
	},
	{
		value: "roll-set",
		label: "Weighted sets",
		icon: Layers,
		description: "Choose one set, then apply its direct outcomes or rolls.",
	},
] as const;

/** Each plan type starts empty; switching types never carries Outcomes across. */
const createPlanFn = (type: PlanType): ProductionDraft.OutcomeTable => {
	switch (type) {
		case "sequence":
			return {
				type,
				outcome: [],
			};
		case "roll":
			return {
				type,
				roll: [],
			};
		case "roll-set":
			return {
				type,
				sets: [],
			};
		default:
			return type satisfies never;
	}
};

/** Root forms expose only their authored selection and probability layers. */
const OutcomeFields = ({
	value,
	onChangeFn,
}: {
	readonly value: ProductionDraft.OutcomeTable;
	readonly onChangeFn: (value: ProductionDraft.OutcomeTable) => void;
}) => {
	const { selection } = useLineAuthoring();
	return match(value)
		.with(
			{
				type: "sequence",
			},
			(root) => (
				<OutcomeList
					inline
					value={root.outcome}
					initialOutcomeIndex={selection.outcomeIndex}
					onChangeFn={(outcome) =>
						onChangeFn({
							...root,
							outcome,
						})
					}
				/>
			),
		)
		.with(
			{
				type: "roll-set",
			},
			(root) => (
				<OutcomeSetsControl
					value={root.sets}
					onChangeFn={(sets) =>
						onChangeFn({
							...root,
							sets,
						})
					}
				/>
			),
		)
		.with(
			{
				type: "roll",
			},
			(root) => (
				<section
					className="grid content-start gap-4"
					data-ui="StudioOutcomeRollFields"
				>
					<RollList
						value={root.roll}
						initialRollIndex={selection.outcomeRollIndex}
						initialOutcomeIndex={selection.outcomeIndex}
						onChangeFn={(roll) =>
							onChangeFn({
								...root,
								roll,
							})
						}
					/>
				</section>
			),
		)
		.exhaustive();
};

/** The plan type choice creates or switches the plan; a direct sequence opens its list in the root pane. */
export const OutcomeControl = (props: Props) => {
	const { value, initialOpen } = props;
	const panels = useContext(StudioFormPanelsContext);
	const { selection } = useLineAuthoring();
	const { value: item, submission } = useFormSession();
	const issues = useFormValidationIssues(value);
	const path = value === undefined ? undefined : readFormValuePathFn(item, value);
	const firstIssue = submission.issues[0];
	const focusAttempt =
		firstIssue !== undefined && path?.every((part, index) => firstIssue.path[index] === part)
			? submission.attempt
			: undefined;
	const planChoice = (
		<StudioChoiceControl
			label="Outcome plan"
			description="Changing the plan type starts an empty plan."
			required={props.optional !== true}
			value={value?.type}
			options={planTypes}
			onChangeFn={(type) => {
				if (type !== value?.type) props.onChangeFn(createPlanFn(type));
			}}
		/>
	);
	if (value === undefined) return planChoice;
	const fields = (
		<div
			className="grid min-h-0 min-w-0 flex-1"
			data-ui="StudioOutcomeRoot"
		>
			<AnimatePresence initial={false}>
				<motion.div
					key={value.type}
					initial={{
						opacity: 0,
					}}
					animate={{
						opacity: 1,
					}}
					exit={{
						opacity: 0,
					}}
					transition={{
						duration: 0.3,
					}}
					className="col-start-1 row-start-1 grid min-h-0 min-w-0 content-start data-[ui-fill=true]:h-full data-[ui-fill=true]:grid-rows-[minmax(0,1fr)]"
					data-ui-fill={value.type !== "roll"}
				>
					<StudioPanelControls className="grid min-h-0 min-w-0 border-0 p-0">
						<OutcomeFields
							value={value}
							onChangeFn={props.onChangeFn}
						/>
					</StudioPanelControls>
				</motion.div>
			</AnimatePresence>
		</div>
	);
	return (
		<div
			className="grid min-w-0 gap-3"
			data-ui="OutcomeControl"
		>
			{planChoice}
			{panels === undefined ? (
				fields
			) : (
				<StudioFormDetailPanel
					title="Outcomes"
					icon={
						planTypes.find(({ value: type }) => type === value.type)?.icon ?? Sparkles
					}
					selectionKey="outcomes"
					initialOpen={
						initialOpen === true ||
						selection.outcomeSetIndex !== undefined ||
						selection.outcomeRollIndex !== undefined ||
						selection.outcomeIndex !== undefined
					}
					focusAttempt={focusAttempt}
					fill={value.type !== "roll"}
					showHeading={value.type === "roll"}
					triggerFn={(openFn) => (
						<div className="grid min-w-0 gap-1">
							<div className="flex min-w-0 items-center gap-3">
								<StudioPanelOpenButton
									data-action="open line outcomes"
									label="View outcomes"
									count={match(value)
										.with(
											{
												type: "sequence",
											},
											({ outcome }) => outcome.length,
										)
										.with(
											{
												type: "roll",
											},
											({ roll }) => roll.length,
										)
										.with(
											{
												type: "roll-set",
											},
											({ sets }) => sets.length,
										)
										.exhaustive()}
									onOpenFn={openFn}
								/>
								{props.optional ? (
									<StudioClearButton
										data-action="clear line outcomes"
										onClick={() => {
											if (openFn()) props.onChangeFn(undefined);
										}}
									/>
								) : null}
							</div>
							{issues[0] === undefined ? null : (
								<span className="text-xs text-danger">{issues[0].message}</span>
							)}
						</div>
					)}
				>
					{() => fields}
				</StudioFormDetailPanel>
			)}
		</div>
	);
};
