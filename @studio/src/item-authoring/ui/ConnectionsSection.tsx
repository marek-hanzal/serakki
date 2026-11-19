import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import type { ItemConnectionFilterSchema } from "~studio/graph/schema/ItemConnectionFilterSchema";
import { GraphQueryResult } from "~studio/graph/ui/GraphQueryResult";
import { useConnectionsSectionController } from "~studio/item-authoring/ui/useConnectionsSectionController";

interface ConnectionsSectionProps extends useConnectionsSectionController.Props {
	readonly onFilterChangeFn: (filter: ItemConnectionFilterSchema.Type) => void;
}

/** Direct role queries and an optional counterpart use the same worker snapshot as Chain. */
export const ConnectionsSection = ({
	filter,
	itemUid,
	onFilterChangeFn,
}: ConnectionsSectionProps) => {
	const controller = useConnectionsSectionController({
		filter,
		itemUid,
	});

	return (
		<div
			className="flex flex-1 flex-col gap-3"
			data-ui="StudioItemConnections"
		>
			<StudioRootCard dataUi="StudioItemConnectionsControls">
				<div className="flex min-w-0 items-end gap-3">
					<div className="min-w-0 flex-1">
						<StudioSearchCombobox
							label="Counterpart"
							labelVisible={false}
							displaySelectedLabel
							placeholder={`Choose a counterpart to inspect its relationships… (${controller.countLabel})`}
							emptyLabel="No matching items"
							emptyDescription="Create an Item in Game → Items to inspect its relationships here."
							value={controller.counterpart}
							options={controller.searchOptions}
							renderPreviewFn={() => null}
							onChangeFn={controller.chooseCounterpartFn}
							onInputChangeFn={controller.changeSearchFn}
						/>
					</div>
					<StudioSelect
						label="Connection type"
						value={filter}
						onChangeFn={onFilterChangeFn}
						size="control"
						options={controller.filterOptions}
					/>
				</div>
			</StudioRootCard>
			<GraphQueryResult state={controller.state} />
		</div>
	);
};
