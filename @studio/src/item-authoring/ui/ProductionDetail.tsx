import { Factory } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { DisabledCapabilityDetail } from "~studio/item-authoring/ui/DisabledCapabilityDetail";
import { ProductionBindingDetail } from "~studio/item-authoring/ui/ProductionBindingDetail";
import { readCapabilityRelatedTermsFn } from "~studio/item-authoring/fn/readCapabilityRelatedTermsFn";
import { ProductionLineOption } from "~studio/production-authoring/ui/ProductionLineOption";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";

/** Projects Production-owned recipes. */
export const ProductionDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: number;
}) => {
	const project = useStudioProject();
	const production = item.production;
	if (production === undefined)
		return (
			<StudioRootCard dataUi="StudioProductionDisabledCard">
				<DisabledCapabilityDetail
					capability="production"
					itemUid={item.uid}
					title="No Production configured"
					actionLabel="Enable"
					icon={Factory}
					size="large"
				/>
			</StudioRootCard>
		);
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioItemProductionDetail"
		>
			<StudioCollectionSelector
				dataUi="StudioProductionBindingsDetail"
				key={`${item.uid}:${selectedUid ?? 0}`}
				initialSelectedIndex={Math.max(
					0,
					production.lines.findIndex(({ uid }) => uid === selectedUid),
				)}
				label="Production Lines"
				navigationCard
				count={production.lines.length}
				itemLabelFn={(index) =>
					production.lines[index].title || `Production Line ${index + 1}`
				}
				itemSearchTermsFn={(index) => [
					production.lines[index].uid,
					production.lines[index].available ?? "",
					production.lines[index].runWhile ?? "",
					production.lines[index].visible ?? "",
				]}
				itemRelatedSearchTermsFn={(index) => {
					const line = production.lines[index];
					return readCapabilityRelatedTermsFn(
						line,
						project.config,
						item,
						[
							production.lines[index].available,
							production.lines[index].runWhile,
							production.lines[index].visible,
						].flatMap((uid) =>
							uid === undefined
								? []
								: [
										uid,
									],
						),
					);
				}}
				renderItemContentFn={(index, label) => {
					const line = production.lines[index];
					return (
						<ProductionLineOption
							ownerItem={item}
							items={project.config.itemById}
							line={line}
							label={label}
						/>
					);
				}}
			>
				{(index) => (
					<ProductionBindingDetail
						item={item}
						production={production.lines[index]}
					/>
				)}
			</StudioCollectionSelector>
		</div>
	);
};
