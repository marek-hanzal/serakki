import { Radar } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { WeightedLinesDetail } from "~/item-authoring/ui/WeightedLinesDetail";
import { OutcomeDetail } from "~/item-authoring/ui/OutcomeDetail";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { Status } from "~/ui/ui/Status";

/** Displays the saved trigger and exact local action without evaluating the world. */
export const ReactionsDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: string;
}) => {
	const reactions = item.reactions ?? [];
	return reactions.length === 0 ? (
		<Status
			icon={Radar}
			variant="flat"
			size="large"
			title="No Reactions configured"
		/>
	) : (
		<StudioCollectionSelector
			key={`${item.uid}:${selectedUid ?? ""}`}
			dataUi="StudioItemReactionsDetail"
			label="Reactions"
			count={reactions.length}
			navigationCard
			initialSelectedIndex={Math.max(
				0,
				reactions.findIndex(({ uid }) => uid === selectedUid),
			)}
			itemLabelFn={(index) => reactions[index].title}
			itemSearchTermsFn={(index) => {
				const reaction = reactions[index];
				return [
					reaction.uid,
					reaction.conditionUid,
					item.conditions.find(({ uid }) => uid === reaction.conditionUid)?.title ?? "",
					...(reaction.type === "sequence" ? [] : reaction.lines).flatMap(
						({ uid, title }) => [
							uid,
							title,
						],
					),
				];
			}}
		>
			{(index) => {
				const reaction = reactions[index];
				const condition = item.conditions.find(({ uid }) => uid === reaction.conditionUid);
				return (
					<div className="grid min-w-0 gap-4">
						<StudioFormCard>
							<FactList>
								<Fact
									label="Condition"
									value={condition?.title ?? "Condition not found"}
								/>
							</FactList>
							{condition === undefined ? null : (
								<RuleSummary
									condition={condition}
									selfCounters={item.counters}
									wrap
								/>
							)}
						</StudioFormCard>
						{reaction.type === "sequence" ? (
							<OutcomeDetail
								item={item}
								outcome={reaction}
							/>
						) : (
							<WeightedLinesDetail
								item={item}
								target={{
									sectionId: "reactions",
									reactionUid: reaction.uid,
								}}
								value={reaction.lines}
							/>
						)}
					</div>
				);
			}}
		</StudioCollectionSelector>
	);
};
