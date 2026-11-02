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
					item.lines.find(({ uid }) => uid === production.lines[index].lineUid)?.title ??
					"Line not found."
				}
				itemSearchTermsFn={(index) => [
					production.lines[index].uid,
					production.lines[index].lineUid,
				]}
				itemRelatedSearchTermsFn={(index) => {
					const line = item.lines.find(
						({ uid }) => uid === production.lines[index].lineUid,
					);
					return line === undefined
						? []
						: readCapabilityRelatedTermsFn(line, project.config, item);
				}}
				renderItemContentFn={(index, label) => {
					const line = item.lines.find(
						({ uid }) => uid === production.lines[index].lineUid,
					);
					return line === undefined ? (
						label
					) : (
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
