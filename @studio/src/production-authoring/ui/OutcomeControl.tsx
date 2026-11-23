// long-file: 305 lines; one Outcome plan control: the plan type choice, the sequence/roll/set bodies and the detail-panel trigger share Props, line selection and the plan's validation issues.
import { useContext } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Dice5, Layers, Sparkles } from "lucide-react";
import { match } from "ts-pattern";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { OutcomeSetsControl } from "~studio/production-authoring/ui/OutcomeSetsControl";
import { RollList } from "~studio/production-authoring/ui/RollList";
import { OutcomeList } from "~studio/production-authoring/ui/OutcomeList";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { StudioPanelControls } from "~studio/studio-control/ui/StudioPanelControls";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";

type PlanType = ProductionDraft.OutcomeTable["type"];

type Props = {
	/** The plan's path; an Interval or Interaction branch plan shares that object with its owner's own fields. */
	readonly path: ReadonlyArray<PropertyKey>;
	readonly initialOpen?: boolean;
} & (
	| {
			readonly clearable?: false;
			readonly value: ProductionDraft.OutcomeTable;
			readonly onChangeFn: (value: ProductionDraft.OutcomeTable) => void;
	  }
	| {
			/** The draft may hold no plan; Clear removes it. */
			readonly clearable: true;
			/** Whether the owner's schema rejects a missing plan; Save then reports it on the plan choice. */
			readonly required: boolean;
			readonly value: ProductionDraft.OutcomeTable | undefined;
			readonly onChangeFn: (value: ProductionDraft.OutcomeTable | undefined) => void;
	  }
);

/** The plan's own fields; an owner's other fields (period, gate) report their issues themselves. */
const PlanSegments = [
	"type",
	"outcome",
	"roll",
	"sets",
];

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
	path,
	value,
	onChangeFn,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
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
					path={[
						...path,
						"outcome",
					]}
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
					path={[
						...path,
						"sets",
					]}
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
						path={[
							...path,
							"roll",
						]}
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
	const { path, value, initialOpen } = props;
	const panels = useContext(StudioFormPanelsContext);
	const { selection } = useLineAuthoring();
	const { issues, focus } = useFormValidation(path, PlanSegments);
	const typeIssue = issues.find((issue) => issue.path[0] === "type");
	const outcomesIssue = issues.find((issue) => issue.path[0] !== "type");
	const planChoice = (
		<StudioChoiceControl
			label="Outcome plan"
			description="Changing the plan type starts an empty plan."
			required={props.clearable !== true || props.required}
			error={typeIssue?.message}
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
							path={path}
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
					focusAttempt={focus?.attempt}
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
								{props.clearable ? (
									<StudioClearButton
										data-action="clear line outcomes"
										onClick={() => {
											if (openFn()) props.onChangeFn(undefined);
										}}
									/>
								) : null}
							</div>
							{outcomesIssue === undefined ? null : (
								<span className="text-xs text-danger">{outcomesIssue.message}</span>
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
