import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";

export const CounterDefinitionDetail = ({
	counter,
}: {
	readonly counter: InitialCounterSchema.Type;
}) => {
	const { config } = useStudioProject();
	return (
		<StudioFormCard>
			<FactList>
				<Fact
					label="Name"
					value={
						config.counters.find(({ uid }) => uid === counter.uid)?.title ?? counter.uid
					}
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
		</StudioFormCard>
	);
};
