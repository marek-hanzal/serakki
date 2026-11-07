import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

/** Displays the recipes and weights of one authored pool. */
export const WeightedLinesDetail = ({
	item,
	value,
	target,
}: {
	readonly item: ItemSchema.Type;
	readonly value: readonly WeightedLinesSchema.Candidate[];
	readonly target: LineEditLink.Target;
}) => {
	const project = useStudioProject();
	return (
		<StudioCollectionSelector
			dataUi="StudioWeightedLinesDetail"
			label="Lines"
			navigationCard
			count={value.length}
			itemLabelFn={(index) => value[index].title}
			itemSearchTermsFn={(index) => [
				value[index].uid,
				value[index].available ?? "",
				item.conditions.find(({ uid }) => uid === value[index].available)?.title ?? "",
				value[index].description ?? "",
			]}
			itemRelatedSearchTermsFn={(index) => {
				const line = value[index];
				const { available } = line;
				return readCapabilityRelatedTermsFn(
					line,
					project.config,
					item,
					available === undefined
						? []
						: [
								available,
							],
				);
			}}
			renderItemContentFn={(index, label) => (
				<ProductionLineOption
					ownerItem={item}
					selfItemUid={item.uid}
					line={value[index]}
					label={label}
					items={project.config.itemById}
				/>
			)}
		>
			{(index) => {
				const line = value[index];
				return (
					<div className="grid gap-[var(--ak-viewport-gap)]">
						<FactList>
							<Fact
								label="Available"
								value={
									value[index].available === undefined
										? "Always"
										: (item.conditions.find(
												({ uid }) => uid === value[index].available,
											)?.title ?? "Condition not found.")
								}
							/>
							<Fact
								label="Weight"
								value={value[index].weight}
							/>
						</FactList>
						<ProductionLineDetail
							item={item}
							line={line}
							target={target}
						/>
					</div>
				);
			}}
		</StudioCollectionSelector>
	);
};
