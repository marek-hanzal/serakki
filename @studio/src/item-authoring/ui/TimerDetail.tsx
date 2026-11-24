import { Clock } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { OutcomeDetail } from "~studio/item-authoring/ui/OutcomeDetail";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~studio/item-authoring/ui/DisabledCapabilityDetail";
import { useRevealEntry } from "~studio/item-authoring/ui/useRevealEntry";

/** Every entry owns one period and action; authored order is execution order. */
export const TimerDetail = ({
	item,
	entryUid,
}: {
	readonly item: ItemSchema.Type;
	/** The Interval an Edit return reveals. */
	readonly entryUid?: number;
}) => {
	const { containerRef, revealedUid } = useRevealEntry(entryUid);
	const timers = item.interval ?? [];
	if (!timers.length)
		return (
			<StudioRootCard dataUi="StudioIntervalDisabledCard">
				<DisabledCapabilityDetail
					capability="interval"
					itemUid={item.uid}
					actionLabel="Enable"
					icon={Clock}
					title="No Intervals configured"
					summary="Add periodic actions to this Item."
					size="large"
				/>
			</StudioRootCard>
		);
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioIntervalsDetail"
			ref={containerRef}
		>
			{timers.map((timer) => (
				<StudioRootCard
					key={timer.uid}
					dataUi="StudioIntervalOutcomesCard"
					data-ui-entry-uid={timer.uid}
					data-ui-revealed={timer.uid === revealedUid}
				>
					<h3 className="text-lg font-semibold leading-tight text-foreground">
						Every {formatDurationFn(timer.intervalMs)}
					</h3>
					<OutcomeDetail
						item={item}
						outcome={timer}
					/>
				</StudioRootCard>
			))}
		</div>
	);
};
