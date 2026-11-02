import { readItemLineSubjectsFn } from "~/item-definition/fn/readItemLineSubjectsFn";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Markdown } from "~/ui/ui/Markdown";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ArrowUpRight, ChevronRight } from "lucide-react";

import { StudioInfoTooltip } from "~/studio-control/ui/StudioInfoTooltip";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { FactList } from "~/ui/ui/FactList";
import { Fact } from "~/ui/ui/Fact";
import { ButtonLink } from "~/ui/ui/ButtonLink";

import type { LineSchema } from "~/production-line/schema/LineSchema";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { OutcomeDetail } from "~/item-authoring/ui/OutcomeDetail";
import { ProductionLineInputs } from "~/item-authoring/ui/ProductionLineInputs";

/** Composes authored Line identity, requirements and outcomes without runtime state. */
export const ProductionLineDetail = ({
	item,
	line,
	executionUid,
}: {
	readonly item: ItemSchema.Type;
	readonly line: LineSchema.Type;
	readonly executionUid?: string;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const subjects = readItemLineSubjectsFn({
		item,
		lineUid: line.uid,
		items: [
			...project.config.itemById.values(),
		],
		executionUid,
	});
	const selfItemUid = subjects.length === 1 ? subjects[0].uid : null;
	return (
		<StudioRootCard
			dataUi="StudioProductionLineDetail"
			data-line-uid={line.uid}
		>
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2">
						<h3 className="text-lg font-semibold leading-tight text-foreground">
							<LineEditLink
								dataUi="StudioProductionLineDetailEditLink"
								itemUid={item.uid}
								lineUid={line.uid}
								sectionId="lines"
							>
								{line.title}
								<ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-accent" />
							</LineEditLink>
						</h3>
					</div>
					{line.description === undefined ? null : (
						<p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
							{line.description}
						</p>
					)}
				</div>
			</div>
			<div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] gap-x-4">
				<section className="flex min-w-0 flex-col">
					<h4 className="flex items-center gap-1 border-b border-line pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
						Inputs
						<StudioInfoTooltip
							content={
								<Markdown>
									{
										"Every requirement must be ready before the Line starts.\n\nProduction delivers materials, spends consumed items and returns reserved tools after work. Counter costs are paid once at Job start; queueing does not pay, and cancelling started work does not refund it.\n\nA Reaction selects materials directly from the Board. Consume spends them immediately; Reserve checks presence without moving them. Its Counter payments and Outcomes form one atomic attempt, so a blocked result spends nothing. Missing inputs leave the Reaction waiting for a later tick while its Condition remains true."
									}
								</Markdown>
							}
						/>
					</h4>
					<div className="flex flex-1 flex-col pt-3">
						<ProductionLineInputs
							input={line.input}
							ownerItem={item}
							selfItemUid={selfItemUid}
						/>
					</div>
				</section>
				<div
					className="grid place-items-center text-muted"
					data-ui="StudioProductionLineFlowChevron"
				>
					<ChevronRight className="size-5" />
				</div>
				<OutcomeDetail
					selfItemUid={selfItemUid}
					item={item}
					emptyLabel="No outcome"
					description={
						<Markdown>
							What this action can create or change. Amounts, chances and conditions
							determine the final result.
						</Markdown>
					}
					outcome={line.outcome}
				/>
			</div>
			<section data-ui="StudioLineConditionsDetail">
				<FactList>
					{LineConditionFields.map((field) => {
						const conditionUid = line[field];
						const condition = item.conditions.find(({ uid }) => uid === conditionUid);
						return (
							<Fact
								key={field}
								label={field[0].toUpperCase() + field.slice(1)}
								value={
									condition === undefined ? (
										"Condition not found."
									) : (
										<ButtonLink
											data-action={`open condition ${conditionUid}`}
											from={studioEntry}
											to="./items/$itemUid/detail/$sectionId"
											params={{
												projectId: project.projectId,
												itemUid: item.uid,
												sectionId: "conditions",
											}}
											search={{
												conditionUid,
											}}
											className="min-h-0 w-fit justify-start border-0 bg-transparent p-0 text-left shadow-none hover:bg-transparent"
										>
											{condition.title}
										</ButtonLink>
									)
								}
							/>
						);
					})}
				</FactList>
			</section>
		</StudioRootCard>
	);
};
