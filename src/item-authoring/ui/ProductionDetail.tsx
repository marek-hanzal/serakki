import { Factory } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { ProductionBindingDetail } from "~/item-authoring/ui/ProductionBindingDetail";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

/** Only the optional capability creates manual work; unused local definitions remain independent. */
export const ProductionDetail = ({
	item,
	selectedUid,
}: {
	readonly item: ItemSchema.Type;
	readonly selectedUid?: string;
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
			<StudioRootCard dataUi="StudioProductionQueueDetail">
				<FactList>
					<Fact
						label="Queue capacity"
						value={production.maxQueueSize}
					/>
				</FactList>
			</StudioRootCard>
			<StudioCollectionSelector
				dataUi="StudioProductionBindingsDetail"
				key={`${item.uid}:${selectedUid ?? ""}`}
				initialSelectedIndex={Math.max(
					0,
					production.lines.findIndex(({ uid }) => uid === selectedUid),
				)}
				label="Production"
				navigationCard
				count={production.lines.length}
				itemLabelFn={(index) =>
					production.lines[index].line.title || `Production ${index + 1}`
				}
				itemSearchTermsFn={(index) => [
					production.lines[index].uid,
					production.lines[index].line.uid,
					production.lines[index].available ?? "",
					production.lines[index].visible ?? "",
				]}
				itemRelatedSearchTermsFn={(index) => {
					const line = production.lines[index].line;
					return readCapabilityRelatedTermsFn(
						line,
						project.config,
						item,
						[
							production.lines[index].available,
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
					const line = production.lines[index].line;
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
