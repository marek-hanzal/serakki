import { Route } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { SelectorDetail } from "~/item-authoring/ui/SelectorDetail";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { Status } from "~/ui/ui/Status";

/** Saved authored profiles only; paths and live automatic choices belong to the engine. */
export const MovesDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: string;
}) => {
	const moves = item.moves ?? [];
	return moves.length === 0 ? (
		<Status
			icon={Route}
			variant="flat"
			size="large"
			title="No Move profiles configured"
		/>
	) : (
		<StudioCollectionSelector
			key={`${item.uid}:${selectedUid ?? ""}`}
			dataUi="StudioItemMovesDetail"
			label="Move"
			count={moves.length}
			navigationCard
			initialSelectedIndex={Math.max(
				0,
				moves.findIndex(({ uid }) => uid === selectedUid),
			)}
			itemLabelFn={(index) => moves[index].title}
			itemSearchTermsFn={(index) => [
				moves[index].uid,
				moves[index].title,
				moves[index].enable,
				moves[index].disable,
				JSON.stringify(moves[index].target ?? "Wander"),
			]}
		>
			{(index) => {
				const move = moves[index];
				return (
					<div className="grid min-w-0 gap-4">
						<StudioFormCard>
							<FactList>
								<Fact
									label="Weight"
									value={String(move.weight)}
								/>
								<Fact
									label="Step"
									value="One neighboring cell"
								/>
							</FactList>
						</StudioFormCard>
						{(
							[
								"enable",
								"disable",
							] as const
						).map((field) => {
							const condition = item.conditions.find(
								({ uid }) => uid === move[field],
							);
							return (
								<StudioFormCard key={field}>
									<FactList>
										<Fact
											label={field === "enable" ? "Enable" : "Disable"}
											value={condition?.title ?? "Condition not found"}
										/>
									</FactList>
									{condition === undefined ? null : (
										<RuleSummary
											ownerItem={item}
											condition={condition}
											ruleSets={item.ruleSets}
											wrap
										/>
									)}
								</StudioFormCard>
							);
						})}
						<StudioFormCard>
							{move.target === undefined ? (
								<p>Wander among legal neighboring cells.</p>
							) : (
								<SelectorDetail
									selector={move.target}
									description="Nearest reachable matching Item in this exact Space. Contact uses ordinary Apply/Receive."
								/>
							)}
						</StudioFormCard>
					</div>
				);
			}}
		</StudioCollectionSelector>
	);
};
