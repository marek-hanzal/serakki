import type { z } from "zod";
import type { ReactNode } from "react";
import { match, P } from "ts-pattern";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import type { OutcomeSequenceSchema } from "~/outcome/schema/OutcomeSequenceSchema";
import { ConditionReferenceDetail } from "~studio/item-authoring/ui/ConditionReferenceDetail";
import { OutcomeRowDetail } from "~studio/item-authoring/ui/OutcomeRowDetail";
import { Markdown } from "~/primitive/ui/Markdown";
import { InfoTooltip } from "~studio/studio-control/ui/InfoTooltip";

interface RowsProps {
	readonly item: ItemSchema.Type;
	readonly selfItemUid: number | null;
	readonly emptyLabel: string;
}

/** An empty direct list is authored "do nothing", so it shows the empty label in place of rows. */
const OutcomeRows = ({
	item,
	selfItemUid,
	emptyLabel,
	outcomes,
}: RowsProps & {
	readonly outcomes: readonly z.infer<typeof OutcomeSchema>[];
}) =>
	outcomes.length === 0 ? (
		<p className="py-3 text-sm text-muted">{emptyLabel}</p>
	) : (
		<div
			className="grid gap-3"
			data-ui="StudioOutcomeDetailRows"
		>
			{outcomes.map((outcome, index) => (
				<OutcomeRowDetail
					key={index}
					item={item}
					index={index}
					outcome={outcome}
					selfItemUid={selfItemUid}
				/>
			))}
		</div>
	);

/** Direct Outcomes list their rows; Rolls head each group with its authored chance. */
const OutcomeGroupDetail = ({
	group,
	...rows
}: RowsProps & {
	readonly group: z.infer<typeof OutcomeSequenceSchema> | z.infer<typeof OutcomeRollsSchema>;
}) =>
	match(group)
		.with(
			{
				type: "sequence",
			},
			({ outcome }) => (
				<OutcomeRows
					{...rows}
					outcomes={outcome}
				/>
			),
		)
		.with(
			{
				type: "roll",
			},
			({ roll }) =>
				roll.map((entry, rollIndex) => (
					<div
						key={rollIndex}
						className="grid gap-2"
						data-ui="StudioOutcomeDetailRoll"
					>
						<h6 className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
							Roll {rollIndex + 1} · {entry.chance}%
						</h6>
						<OutcomeRows
							{...rows}
							outcomes={entry.outcome}
						/>
					</div>
				)),
		)
		.exhaustive();

/** Renders an authored Outcome plan as read-only Edit-list rows under its gates, sets and rolls. */
export const OutcomeDetail = ({
	item,
	emptyLabel = "No outcome configured.",
	outcome,
	title,
	description,
	selfItemUid = item.uid,
}: {
	readonly item: ItemSchema.Type;
	readonly selfItemUid?: number | null;
	readonly emptyLabel?: string;
	readonly outcome:
		| z.infer<typeof OutcomePlanSchema>
		| z.infer<typeof InteractionBranchSchema>
		| IntervalSchema.Type;
	readonly title?: ReactNode;
	readonly description?: ReactNode;
}) => {
	const rows = {
		item,
		selfItemUid,
		emptyLabel,
	};
	return (
		<section
			className="min-w-0"
			data-ui="StudioOutcomeDetail"
		>
			<h4 className="flex items-center gap-1 pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
				{title ?? "Outcomes"}
				<InfoTooltip
					content={
						description ?? (
							<Markdown>
								What this action can create or change. Amounts, chances and
								conditions determine the final result.
							</Markdown>
						)
					}
				/>
			</h4>
			{match(outcome)
				.with(
					{
						available: P.number,
					},
					({ available }) => (
						<ConditionReferenceDetail
							conditionUid={available}
							item={item}
						/>
					),
				)
				.otherwise(() => null)}
			{match(outcome)
				.with(
					{
						type: "roll-set",
					},
					({ sets }) => {
						const totalWeight = sets.reduce((total, { weight }) => total + weight, 0);
						return (
							<div className="flex flex-col gap-6">
								{sets.map((set, setIndex) => (
									<div
										key={setIndex}
										className="grid min-w-0 gap-3"
										data-ui="StudioOutcomeDetailSet"
									>
										{sets.length > 1 ? (
											<header
												className="flex items-center gap-3"
												data-ui="StudioOutcomeDetailSetHeading"
											>
												<h5 className="shrink-0 text-lg font-semibold text-foreground">
													Outcome set {setIndex + 1}
												</h5>
												<span className="min-w-0 flex-1 border-t border-line-strong" />
												<span className="shrink-0 text-lg font-bold tabular-nums text-foreground">
													Weight {set.weight} ·{" "}
													{Number(
														((set.weight / totalWeight) * 100).toFixed(
															1,
														),
													)}{" "}
													%
												</span>
											</header>
										) : (
											<div className="border-t border-line" />
										)}
										<ConditionReferenceDetail
											conditionUid={set.available}
											item={item}
										/>
										<OutcomeGroupDetail
											{...rows}
											group={set}
										/>
									</div>
								))}
							</div>
						);
					},
				)
				.otherwise((group) => (
					<div className="grid gap-3 border-t border-line pt-3">
						<OutcomeGroupDetail
							{...rows}
							group={group}
						/>
					</div>
				))}
		</section>
	);
};
