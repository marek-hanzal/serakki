import { useMemo, useState } from "react";
import type { useEditorSelectController } from "~/editor-control/ui/useEditorSelectController";
import { readItemChainQueryFn } from "~/graph/fn/readItemChainQueryFn";
import { useEditorGraphQuery } from "~/graph/ui/useEditorGraphQuery";
import { type EditorGraphQueryState } from "~/graph/type/EditorGraphQueryState";
import { useTranslator } from "~/translation/ui/useTranslator";

export namespace useItemChainController {
	export interface Props {
		readonly itemUid: string;
	}
	export interface Output {
		readonly depth: string;
		readonly depthOptions: readonly useEditorSelectController.Option<string>[];
		readonly state: EditorGraphQueryState;
		readonly changeDepthFn: (depth: string) => void;
	}
}

/** Depth is view intent across Items; the graph hook owns query cancellation and settlement. */
export const useItemChainController = ({
	itemUid,
}: useItemChainController.Props): useItemChainController.Output => {
	const translator = useTranslator();
	const [depth, setDepthFn] = useState("5");
	const query = useMemo(
		() => readItemChainQueryFn(itemUid, Number(depth)),
		[
			itemUid,
			depth,
		],
	);
	const state = useEditorGraphQuery(query);
	return {
		depth,
		depthOptions: Array.from(
			{
				length: 12,
			},
			(_, index) => ({
				value: String(index + 1),
				label: `${translator.textFn("Depth")} ${index + 1}`,
			}),
		),
		state,
		changeDepthFn: setDepthFn,
	};
};
