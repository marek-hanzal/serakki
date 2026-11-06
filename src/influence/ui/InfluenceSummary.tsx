import { Sparkles } from "lucide-react";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

/** Keeps both the change and its activation visible at the saved consumer. */
export const InfluenceSummary = ({
	item,
	influence,
	target,
}: {
	readonly item: ItemSchema.Type;
	readonly influence: InfluenceSchema.Type;
	readonly target: readInfluenceChangeLabelFn.Target;
}) => {
	const condition = item.conditions.find(({ uid }) => uid === influence.conditionUid);
	return (
		<section
			className="grid gap-4"
			data-ui="InfluenceSummary"
		>
			<StudioFormSectionDivider
				title={influence.title}
				icon={Sparkles}
			/>
			<FactList>
				<Fact
					label="Change"
					value={readInfluenceChangeLabelFn(influence.modifier, target)}
				/>
				<Fact
					label="Condition"
					value={condition?.title ?? "Condition not found."}
				/>
			</FactList>
			{condition === undefined ? null : (
				<RuleSummary
					condition={condition}
					selfCounters={item.counters}
					wrap
				/>
			)}
		</section>
	);
};
