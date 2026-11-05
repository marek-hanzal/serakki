import { Markdown } from "~/ui/ui/Markdown";
import { Clock } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { WeightedLinesDetail } from "~/item-authoring/ui/WeightedLinesDetail";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";

/** Presents authored interval timing and owned lines. */
export const IntervalDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const timer = item.interval;
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioIntervalDetail"
		>
			{timer === undefined ? (
				<StudioRootCard dataUi="StudioIntervalDisabledCard">
					<DisabledCapabilityDetail
						capability="interval"
						itemUid={item.uid}
						actionLabel="Enable"
						icon={Clock}
						title="No Interval configured"
						summary="Add a recurring Interval to this item."
						size="large"
					/>
				</StudioRootCard>
			) : (
				<StudioRootCard dataUi="StudioIntervalScheduleCard">
					<DetailFacts>
						<DetailFact
							label="Interval"
							description={
								<Markdown>
									Time between immediate attempts to run one available Line. Each
									pulse applies its inputs and Outcomes without a Job.
								</Markdown>
							}
							value={formatDurationFn(timer.intervalMs)}
						/>
					</DetailFacts>
				</StudioRootCard>
			)}
			{timer === undefined ? null : (
				<WeightedLinesDetail
					item={item}
					target={{
						sectionId: "interval",
					}}
					value={item.interval?.lines ?? []}
				/>
			)}
		</div>
	);
};
