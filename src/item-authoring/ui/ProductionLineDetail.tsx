import { Markdown } from "~/ui/ui/Markdown";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import type { ReactNode } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArrowUpRight, ChevronRight } from "lucide-react";

import { StudioInfoTooltip } from "~/studio-control/ui/StudioInfoTooltip";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import { FactList } from "~/ui/ui/FactList";
import { Fact } from "~/ui/ui/Fact";
import { ButtonLink } from "~/ui/ui/ButtonLink";

import type { LineSchema } from "~/production-line/schema/LineSchema";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { OutcomeDetail } from "~/item-authoring/ui/OutcomeDetail";
import { ProductionLineInputs } from "~/item-authoring/ui/ProductionLineInputs";

import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import { readLineSectionFn } from "~/item-authoring/fn/readLineSectionFn";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";

const LineFlag = ({
	checked,
	label,
	description,
}: {
	readonly checked: boolean;
	readonly label: ReactNode;
	readonly description: ReactNode;
}) => {
	return (
		<span
			className="inline-flex items-center gap-1 rounded-full border border-control-border bg-secondary-subtle px-2.5 py-1 text-xs font-semibold text-muted data-[ui-selected=true]:border-control-selected data-[ui-selected=true]:bg-secondary-selected data-[ui-selected=true]:text-secondary-foreground"
			{...readDataUiFn({
				dataUi: "StudioProductionLineFlag",
				state: {
					selected: checked,
				},
			})}
		>
			{label}
			<StudioInfoTooltip content={description} />
		</span>
	);
};

const LineRuntime = ({ runtimeMs }: { readonly runtimeMs: number }) => (
	<div className="grid min-w-32 gap-1 text-right">
		<p className="flex items-center justify-end gap-1 text-xs font-medium uppercase tracking-[0.08em] text-muted">
			Production time
			<StudioInfoTooltip
				content={
					<Markdown>
						{
							"The base time for one job, before its active Influences apply. The final time is captured when the job starts. A duration of zero finishes on the next game update."
						}
					</Markdown>
				}
			/>
		</p>
		<div className="grid">
			<p className="self-center font-semibold tabular-nums text-foreground">
				{formatDurationFn(runtimeMs)}
			</p>
		</div>
	</div>
);

/** Composes authored line identity, runtime, inputs, and outputs without runtime state. */
export const ProductionLineDetail = ({
	itemUid,
	line,
}: {
	readonly itemUid: string;
	readonly line: LineSchema.Type;
}) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	return (
		<StudioRootCard
			dataUi="StudioProductionLineDetail"
			data-line-uid={line.uid}
		>
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-2">
						{line.artwork === undefined ? null : (
							<StudioResourceThumbnail
								resourceUid={line.artwork}
								size="sm"
							/>
						)}
						<h3 className="text-lg font-semibold leading-tight text-foreground">
							<LineEditLink
								dataUi="StudioProductionLineDetailEditLink"
								itemUid={itemUid}
								lineUid={line.uid}
								sectionId={readLineSectionFn(line)}
							>
								{line.title}
								<ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-accent" />
							</LineEditLink>
						</h3>
						{line.trigger === LineTriggerEnumSchema.enum.manual && (
							<LineFlag
								checked={line.default}
								label="Default"
								description={
									<Markdown>
										{"The line initially selected for manual production.\n"}
									</Markdown>
								}
							/>
						)}
						{line.trigger !== LineTriggerEnumSchema.enum.manual && (
							<LineFlag
								checked
								label={
									<>
										{line.trigger ===
										LineTriggerEnumSchema.enum["item-termination"]
											? "Item ending"
											: "Interval"}{" "}
										· {line.weight}
									</>
								}
								description={
									<Markdown>
										{line.trigger ===
										LineTriggerEnumSchema.enum["item-termination"]
											? "When this Item ends, one available line for that ending is chosen. A higher Weight makes this line more likely to be chosen."
											: "Each time the Interval timer fires, one available line is chosen. A higher Weight makes this line more likely to be chosen."}
									</Markdown>
								}
							/>
						)}
					</div>
					{line.description === undefined ? null : (
						<p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
							{line.description}
						</p>
					)}
				</div>
				<LineRuntime runtimeMs={line.runtimeMs} />
			</div>
			<div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] gap-x-4">
				<section className="min-w-0">
					<h4 className="flex items-center gap-1 border-b border-line pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
						Inputs
						<StudioInfoTooltip
							content={
								<Markdown>
									{
										"Every requirement must be ready before the line starts.\n\n- **Consumed materials** disappear.\n- **Reserved materials** return afterward.\n- **Self Units** come from this item.\n- **Target Units** come from a matching Board item.\n"
									}
								</Markdown>
							}
						/>
					</h4>
					<div className="pt-3">
						<ProductionLineInputs input={line.input} />
					</div>
				</section>
				<div
					className="grid place-items-center text-muted"
					data-ui="StudioProductionLineFlowChevron"
				>
					<ChevronRight className="size-5" />
				</div>
				<OutcomeDetail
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
						const condition = project.config.conditions.find(
							({ uid }) => uid === conditionUid,
						);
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
											to="./conditions/$conditionUid/detail"
											params={{
												projectId: project.projectId,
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
			{(line.influences?.length ?? 0) > 0 ? (
				<section data-ui="StudioLineInfluencesDetail">
					<FactList columns={1}>
						<Fact
							label="Influences"
							value={
								<div className="grid gap-2">
									{line.influences?.map((influenceUid) => {
										const influence = project.config.influences.find(
											({ uid }) => uid === influenceUid,
										);
										if (influence === undefined)
											return (
												<span key={influenceUid}>Influence not found.</span>
											);
										return (
											<div
												key={influenceUid}
												className="flex min-w-0 items-baseline gap-3"
											>
												<ButtonLink
													data-action={`open influence ${influenceUid}`}
													from={studioEntry}
													to="./influences/$influenceUid/detail"
													params={{
														projectId: project.projectId,
														influenceUid,
													}}
													className="min-h-0 w-fit justify-start border-0 bg-transparent p-0 text-left shadow-none hover:bg-transparent"
												>
													{influence.title}
												</ButtonLink>
												<span className="text-muted">
													{readInfluenceChangeLabelFn(influence.modifier)}
												</span>
											</div>
										);
									})}
								</div>
							}
						/>
					</FactList>
				</section>
			) : null}
		</StudioRootCard>
	);
};
