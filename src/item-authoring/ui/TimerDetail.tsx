import { Clock } from "lucide-react";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { WeightedLinesDetail } from "~/item-authoring/ui/WeightedLinesDetail";
import { OutcomeDetail } from "~/item-authoring/ui/OutcomeDetail";
import { formatDurationFn } from "~/ui/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** Every entry owns one period and action; authored order is execution order. */
export const TimerDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: string;
}) => {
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
		<StudioCollectionSelector
			key={selectedUid}
			initialSelectedIndex={Math.max(
				0,
				timers.findIndex(({ uid }) => uid === selectedUid),
			)}
			itemKeyFn={(index) => timers[index].uid}
			dataUi="StudioIntervalsDetail"
			label="Intervals"
			navigationCard
			count={timers.length}
			itemLabelFn={(index) => `Every ${formatDurationFn(timers[index].intervalMs)}`}
			itemSearchTermsFn={(index) => [
				timers[index].uid,
			]}
		>
			{(index) => {
				const timer = timers[index];
				return match(timer)
					.with(
						{
							type: P.union("sequence", "roll", "roll-set"),
						},
						(outcome) => (
							<StudioRootCard dataUi="StudioIntervalOutcomesCard">
								<OutcomeDetail
									item={item}
									outcome={outcome}
								/>
							</StudioRootCard>
						),
					)
					.otherwise(({ lines }) => (
						<WeightedLinesDetail
							item={item}
							value={lines}
							target={{
								sectionId: "interval",
								intervalUid: timer.uid,
							}}
						/>
					));
			}}
		</StudioCollectionSelector>
	);
};
