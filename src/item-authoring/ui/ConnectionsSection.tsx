import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import type { ItemConnectionFilterSchema } from "~/graph/schema/ItemConnectionFilterSchema";
import { GraphQueryResult } from "~/graph/ui/GraphQueryResult";
import { useConnectionsSectionController } from "~/item-authoring/ui/useConnectionsSectionController";
import { useTranslator } from "~/translation/ui/useTranslator";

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
	const translator = useTranslator();
	return (
		<div
			className="flex flex-1 flex-col gap-3"
			data-ui="StudioItemConnections"
		>
			<StudioRootCard dataUi="StudioItemConnectionsControls">
				<div className="flex min-w-0 items-end gap-3">
					<div className="min-w-0 flex-1">
						<StudioSearchCombobox
							label={translator.textFn("Counterpart")}
							labelVisible={false}
							displaySelectedLabel
							placeholder={`${translator.textFn(
								"Choose a counterpart to inspect its relationships…",
							)} (${controller.countLabel})`}
							emptyLabel={translator.textFn("No matching items")}
							value={controller.counterpart}
							options={controller.searchOptions}
							renderPreviewFn={() => null}
							onChangeFn={controller.chooseCounterpartFn}
							onInputChangeFn={controller.changeSearchFn}
						/>
					</div>
					<StudioSelect
						label={translator.textFn("Connection type")}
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
