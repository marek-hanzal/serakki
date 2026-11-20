import { Clock } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { OutcomeDetail } from "~studio/item-authoring/ui/OutcomeDetail";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";
import { DisabledCapabilityDetail } from "~studio/item-authoring/ui/DisabledCapabilityDetail";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";

/** Every entry owns one period and action; authored order is execution order. */
export const TimerDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: number;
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
			{(index) => (
				<StudioRootCard dataUi="StudioIntervalOutcomesCard">
					<OutcomeDetail
						item={item}
						outcome={timers[index]}
					/>
				</StudioRootCard>
			)}
		</StudioCollectionSelector>
	);
};
