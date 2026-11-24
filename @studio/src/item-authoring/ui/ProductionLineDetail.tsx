import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { Markdown } from "~/primitive/ui/Markdown";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioResourceThumbnail } from "~studio/authoring-form/ui/StudioResourceThumbnail";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { InfoTooltip } from "~studio/studio-control/ui/InfoTooltip";
import { FactList } from "~studio/studio-control/ui/FactList";
import { Fact } from "~studio/studio-control/ui/Fact";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { ProductionEditLink } from "~studio/production-authoring/ui/ProductionEditLink";
import { OutcomeDetail } from "~studio/item-authoring/ui/OutcomeDetail";
import { ProductionLineInputs } from "~studio/item-authoring/ui/ProductionLineInputs";

/** Presents one saved Production Line: its settings, inputs and outcomes, without runtime state. */
export const ProductionLineDetail = ({
	item,
	line,
	revealed,
}: {
	readonly item: ItemSchema.Type;
	readonly line: ProductionLineSchema.Type;
	/** An Edit return revealed this Line. */
	readonly revealed: boolean;
}) => {
	const conditionTitleFn = (uid: number | undefined) =>
		uid === undefined
			? "Always"
			: (item.conditions.find((condition) => condition.uid === uid)?.title ??
				"Missing Condition");
	return (
		<StudioRootCard
			dataUi="StudioProductionLineDetail"
			data-ui-entry-uid={line.uid}
			data-ui-revealed={revealed}
		>
			<div className="min-w-0">
				<h3 className="flex min-w-0 items-center gap-2 text-lg font-semibold leading-tight text-foreground">
					{line.artwork === undefined ? null : (
						<StudioResourceThumbnail
							resourceUid={line.artwork}
							size="sm"
						/>
					)}
					<ProductionEditLink
						itemUid={item.uid}
						productionUid={line.uid}
					>
						{line.title}
						<ArrowUpRight className="size-4 shrink-0 text-muted transition-colors group-hover:text-accent" />
					</ProductionEditLink>
				</h3>
				{line.description === undefined ? null : (
					<p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
						{line.description}
					</p>
				)}
			</div>
			<FactList>
				<Fact
					label="Duration"
					value={formatDurationFn(line.runtimeMs)}
				/>
				<Fact
					label="Interface"
					value={line.ui === "simple" ? "Simple" : "Detailed"}
				/>
				<Fact
					label="Available"
					value={conditionTitleFn(line.available)}
				/>
				<Fact
					label="Run while"
					value={conditionTitleFn(line.runWhile)}
				/>
				<Fact
					label="Visible"
					value={conditionTitleFn(line.visible)}
				/>
			</FactList>
			<div className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] gap-x-4">
				<section className="flex min-w-0 flex-col">
					<h4 className="flex items-center gap-1 border-b border-line pb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
						Inputs
						<InfoTooltip
							content={
								<Markdown>
									{
										"Every input must be ready before the Line starts.\n\nProduction requires the complete supply and permanently consumes the complete disjoint Board material cohort atomically at Job start. Spent identities and their Inventories are gone. Cancelling started work does not refund them, and blocked output never charges again.\n\nReusable tools stay on the Board and may serve several Lines. Require them in Available when they are needed only at start, or in Run while when they must remain present: losing a matching tool pauses Production; any matching replacement can resume it."
									}
								</Markdown>
							}
						/>
					</h4>
					<div className="flex flex-1 flex-col pt-3">
						<ProductionLineInputs input={line.input} />
					</div>
				</section>
				<div className="grid place-items-center text-muted">
					<ChevronRight className="size-5" />
				</div>
				<OutcomeDetail
					selfItemUid={item.uid}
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
		</StudioRootCard>
	);
};
