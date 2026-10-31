import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ProductionLineDetail } from "~/item-authoring/ui/ProductionLineDetail";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** Reads local definitions at their exact authored reference slots. */
export const LineReferencesDetail = ({
	item,
	value,
}: {
	readonly item: ItemSchema.Type;
	readonly value: readonly string[];
}) => {
	const project = useStudioProject();
	const lines = value.map((lineUid) => item.lines.find(({ uid }) => uid === lineUid));
	return (
		<StudioCollectionSelector
			dataUi="StudioLineReferencesDetail"
			label="Lines"
			navigationCard
			count={value.length}
			itemLabelFn={(index) => lines[index]?.title ?? "Line not found."}
			itemSearchTermsFn={(index) => [
				value[index],
				lines[index]?.description ?? "",
			]}
			itemRelatedSearchTermsFn={(index) => {
				const line = lines[index];
				return line === undefined ? [] : readCapabilityRelatedTermsFn(line, project.config);
			}}
			renderItemContentFn={(index, label) => {
				const line = lines[index];
				return line === undefined ? (
					label
				) : (
					<ProductionLineOption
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
					<ProductionLineDetail
						itemUid={item.uid}
						line={line}
					/>
				);
			}}
		</StudioCollectionSelector>
	);
};
