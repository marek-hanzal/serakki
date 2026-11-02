import { Gauge } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { Status } from "~/ui/ui/Status";

export const CountersDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: string;
}) => {
	const counters = item.counters ?? [];
	return counters.length === 0 ? (
		<Status
			icon={Gauge}
			variant="flat"
			size="large"
			title="No Counters configured"
		/>
	) : (
		<StudioCollectionSelector
			key={`${item.uid}:${selectedUid ?? ""}`}
			dataUi="StudioItemCountersDetail"
			label="Counters"
			count={counters.length}
			navigationCard
			initialSelectedIndex={Math.max(
				0,
				counters.findIndex(({ uid }) => uid === selectedUid),
			)}
			itemLabelFn={(index) => counters[index].title}
			itemSearchTermsFn={(index) => [
				counters[index].uid,
				counters[index].title,
			]}
		>
			{(index) => {
				const counter = counters[index];
				return (
					<StudioFormCard>
						<FactList>
							<Fact
								label="Name"
								value={counter.title}
							/>
							<Fact
								label="Initial value"
								value={String(counter.initial)}
							/>
							<Fact
								label="Minimum"
								value={
									counter.min === undefined
										? "No lower bound"
										: String(counter.min)
								}
							/>
							<Fact
								label="Maximum"
								value={
									counter.max === undefined
										? "No upper bound"
										: String(counter.max)
								}
							/>
						</FactList>
						{(counter.influences ?? []).map((uid) => {
							const influence = item.influences.find((value) => value.uid === uid);
							return (
								<Fact
									key={uid}
									label={influence?.title ?? "Influence not found"}
									value={
										influence === undefined
											? uid
											: readInfluenceChangeLabelFn(influence.modifier)
									}
								/>
							);
						})}
					</StudioFormCard>
				);
			}}
		</StudioCollectionSelector>
	);
};
