import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";

/** Reads local definitions at their exact authored reference slots. */
export const LineReferencesDetail = ({
	item,
	value,
}: {
	readonly item: ItemSchema.Type;
	readonly value: readonly {
		readonly lineUid: LineReferenceSchema.Type["lineUid"];
		readonly weight?: LineReferenceSchema.Type["weight"];
	}[];
}) => {
	const project = useStudioProject();
	const lines = value.map(({ lineUid }) => item.lines.find(({ uid }) => uid === lineUid));
	return (
		<StudioCollectionSelector
			dataUi="StudioLineReferencesDetail"
			label="Lines"
			navigationCard
			count={value.length}
			itemLabelFn={(index) => lines[index]?.title ?? "Line not found."}
			itemSearchTermsFn={(index) => [
				value[index].lineUid,
				lines[index]?.description ?? "",
			]}
			itemRelatedSearchTermsFn={(index) => {
				const line = lines[index];
				return line === undefined
					? []
					: readCapabilityRelatedTermsFn(line, project.config, item);
			}}
			renderItemContentFn={(index, label) => {
				const line = lines[index];
				return line === undefined ? (
					label
				) : (
					<ProductionLineOption
						ownerItem={item}
						line={line}
						label={label}
						items={project.config.itemById}
					/>
				);
			}}
		>
			{(index) => {
				const line = lines[index];
				return line === undefined ? null : (
					<div className="grid gap-[var(--ak-viewport-gap)]">
						{value[index].weight === undefined ? null : (
							<FactList>
								<Fact
									label="Weight"
									value={value[index].weight}
								/>
							</FactList>
						)}
						<ProductionLineDetail
							item={item}
							line={line}
						/>
					</div>
				);
			}}
		</StudioCollectionSelector>
	);
};
