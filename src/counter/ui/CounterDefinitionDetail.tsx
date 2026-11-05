import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { InfluenceSummary } from "~/influence/ui/InfluenceSummary";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

export const CounterDefinitionDetail = ({
	item,
	counter,
}: {
	readonly item: ItemSchema.Type;
	readonly counter: CounterSchema.Type;
}) => (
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
				value={counter.min === undefined ? "No lower bound" : String(counter.min)}
			/>
			<Fact
				label="Maximum"
				value={counter.max === undefined ? "No upper bound" : String(counter.max)}
			/>
		</FactList>
		{(counter.influences ?? []).map((influence) => (
			<InfluenceSummary
				key={influence.uid}
				item={item}
				influence={influence}
			/>
		))}
	</StudioFormCard>
);
