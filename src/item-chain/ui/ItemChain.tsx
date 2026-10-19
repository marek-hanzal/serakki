import { useItemChainController } from "~/item-chain/ui/useItemChainController";
import { GraphQueryResult } from "~/graph/ui/GraphQueryResult";
import { EditorSelect } from "~/editor-control/ui/EditorSelect";
import { useTranslator } from "~/translation/ui/useTranslator";

/** Editor consequence traversal uses the shared authored graph preset. */
export const ItemChain = ({ itemUid }: useItemChainController.Props) => {
	const translator = useTranslator();
	const controller = useItemChainController({
		itemUid,
	});
	return (
		<section
			data-ui="EditorItemChain"
			className="flex flex-col gap-3"
		>
			<div className="flex justify-end">
				<EditorSelect
					label={translator.textFn("Depth")}
					size="control"
					value={controller.depth}
					onChangeFn={controller.changeDepthFn}
					options={controller.depthOptions}
				/>
			</div>
			<GraphQueryResult
				state={controller.state}
				showPaths
			/>
		</section>
	);
};
