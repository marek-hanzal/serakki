// long-file: 257 lines; one Outcome table control: root type choice, sequence/roll/set fields and the detail-panel trigger share Props, line selection and validation issues.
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
import { StudioAddChoiceOptions } from "~studio/studio-control/ui/StudioAddChoiceOptions";
import { StudioPanelControls } from "~studio/studio-control/ui/StudioPanelControls";
import { StudioClearButton } from "~studio/studio-control/ui/StudioClearButton";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";
import { StudioPanelOpenButton } from "~studio/studio-control/ui/StudioPanelOpenButton";

interface Props {
	readonly value: ProductionDraft.OutcomeTable | undefined;
	readonly inline?: boolean;
	readonly initialOpen?: boolean;
	readonly error?: string;
	readonly focusAttempt?: number;
	readonly onChangeFn: (value: ProductionDraft.OutcomeTable | undefined) => void;
}

/** Root forms expose only their authored selection and probability layers. */
const OutcomeFields = ({ value, onChangeFn, inline }: Props) => {
	const { selection } = useLineAuthoring();
	return match(value)
		.with(undefined, () => (
			<StudioAddChoiceOptions
				focusShortcuts
				onChooseFn={(option) => option.onSelectFn()}
				options={[
					{
						id: "sequence",
						label: "Direct outcomes",
						description: "Apply these outcomes in order, without a chance check.",
						icon: <Sparkles />,
						onSelectFn: () =>
							onChangeFn({
								type: "sequence",
								outcome: [],
							}),
					},
					{
						id: "roll",
						label: "Rolls",
						description: "Check each roll and apply its results.",
						icon: <Dice5 />,
						onSelectFn: () =>
							onChangeFn({
								type: "roll",
								roll: [],
							}),
					},
					{
						id: "roll-set",
						label: "Weighted sets",
						description: "Choose one set, then apply its direct outcomes or rolls.",
						icon: <Layers />,
						onSelectFn: () =>
							onChangeFn({
								type: "roll-set",
								sets: [],
							}),
					},
				]}
			/>
		))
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
						onChangeFn(
							sets === undefined
								? undefined
								: {
										...root,
										sets,
									},
						)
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
						inline={inline}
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

/** A direct sequence opens its Outcome list in the root pane, without a Roll pane. */
export const OutcomeControl = ({
	value,
	inline,
	initialOpen,
	error,
	focusAttempt: requestedFocusAttempt,
	onChangeFn,
}: Props) => {
	const panels = useContext(StudioFormPanelsContext);
	const { selection, values, validationIssues, submissionAttempts } = useLineAuthoring();
	const issues = useFormValidationIssues(value);
	const path = value === undefined ? undefined : readFormValuePathFn(values, value);
	const firstIssue = validationIssues[0];
	const focusAttempt =
		requestedFocusAttempt ??
		(firstIssue !== undefined && path?.every((part, index) => firstIssue.path[index] === part)
			? submissionAttempts
			: undefined);
	const fields = (
		<div
			className="grid min-h-0 min-w-0 flex-1"
			data-ui="StudioOutcomeRoot"
		>
			<AnimatePresence initial={false}>
				<motion.div
					key={value?.type ?? "create"}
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
					data-ui-fill={value?.type === "roll-set" || value?.type === "sequence"}
				>
					<StudioPanelControls className="grid min-h-0 min-w-0 border-0 p-0">
						<OutcomeFields
							inline={inline}
							value={value}
							onChangeFn={onChangeFn}
						/>
					</StudioPanelControls>
				</motion.div>
			</AnimatePresence>
		</div>
	);
	if (inline || panels === undefined) return fields;
	return (
		<StudioFormDetailPanel
			title="Outcomes"
			icon={match(value?.type)
				.with("roll", () => Dice5)
				.with("roll-set", () => Layers)
				.otherwise(() => Sparkles)}
			selectionKey="outcomes"
			initialOpen={
				initialOpen === true ||
				selection.outcomeSetIndex !== undefined ||
				selection.outcomeRollIndex !== undefined ||
				selection.outcomeIndex !== undefined
			}
			focusAttempt={focusAttempt}
			fill={value?.type === "roll-set" || value?.type === "sequence"}
			showHeading={value?.type !== "roll-set" && value?.type !== "sequence"}
			triggerFn={(openFn) => (
				<div className="grid min-w-0 gap-1">
					<div className="flex min-w-0 items-center gap-3">
						<StudioPanelOpenButton
							data-action="open line outcomes"
							label={value === undefined ? "Set up outcomes" : "View outcomes"}
							count={match(value)
								.with(undefined, () => 0)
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
						{value === undefined ? null : (
							<StudioClearButton
								data-action="clear line outcomes"
								onClick={() => {
									if (openFn()) onChangeFn(undefined);
								}}
							/>
						)}
					</div>
					{error === undefined && issues[0] === undefined ? null : (
						<span className="text-xs text-danger">{error ?? issues[0]?.message}</span>
					)}
				</div>
			)}
		>
			{() => fields}
		</StudioFormDetailPanel>
	);
};
