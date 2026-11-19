import { useItemChainController } from "~studio/item-chain/ui/useItemChainController";
import { GraphQueryResult } from "~studio/graph/ui/GraphQueryResult";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import { ItemChainResult } from "~studio/item-chain/ui/ItemChainResult";
import { ItemChainPaths } from "~studio/item-chain/ui/ItemChainPaths";
import { StudioInputClassName } from "~studio/studio-control/constant/StudioInputClassName";

/** Studio consequence traversal uses the shared authored graph preset. */
export const ItemChain = ({
	itemUid,
	view = "chain",
}: useItemChainController.Props & {
	readonly view?: "chain" | "paths";
}) => {
	const controller = useItemChainController({
		itemUid,
	});
	return (
		<section
			data-ui="StudioItemChain"
			className="flex flex-col gap-3"
		>
			<div className="flex items-center justify-end gap-3">
				{view !== "chain" ? null : (
					<div className="min-w-0 flex-1">
						<input
							type="search"
							className={StudioInputClassName}
							data-ui="StudioChainSearch"
							placeholder="Filter shown results…"
							title="Filter by item, recipe or relationship"
							value={controller.search}
							onChange={(event) =>
								controller.changeSearchFn(event.currentTarget.value)
							}
						/>
					</div>
				)}
				<StudioSelect
					label="Depth"
					size="control"
					value={controller.depth}
					onChangeFn={controller.changeDepthFn}
					options={controller.depthOptions}
				/>
			</div>
			<GraphQueryResult
				state={controller.state}
				renderResultFn={(result) =>
					view === "chain" ? (
						<ItemChainResult
							result={result}
							itemUid={itemUid}
							search={controller.searchQuery}
						/>
					) : (
						<ItemChainPaths result={result} />
					)
				}
			/>
		</section>
	);
};
