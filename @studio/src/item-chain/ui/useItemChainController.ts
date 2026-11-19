import { useMemo, useState } from "react";
import type { useStudioSelectController } from "~studio/studio-control/ui/useStudioSelectController";
import { readItemChainQueryFn } from "~studio/graph/fn/readItemChainQueryFn";
import { useStudioGraphQuery } from "~studio/graph/ui/useStudioGraphQuery";
import { type StudioGraphQueryState } from "~studio/graph/type/StudioGraphQueryState";
import { useDebouncedSearchQuery } from "~studio/ui/ui/useDebouncedSearchQuery";

export namespace useItemChainController {
	export interface Props {
		readonly itemUid: number;
	}
	export interface Output {
		readonly depth: string;
		readonly search: string;
		readonly searchQuery: string;
		readonly depthOptions: readonly useStudioSelectController.Option<string>[];
		readonly state: StudioGraphQueryState;
		readonly changeDepthFn: (depth: string) => void;
		readonly changeSearchFn: (search: string) => void;
	}
}

/** Depth is view intent across Items; the graph hook owns query cancellation and settlement. */
export const useItemChainController = ({
	itemUid,
}: useItemChainController.Props): useItemChainController.Output => {
	const [depth, setDepthFn] = useState("5");
	const [search, setSearchFn] = useState("");
	const searchQuery = useDebouncedSearchQuery(search);
	const query = useMemo(
		() => readItemChainQueryFn(itemUid, Number(depth)),
		[
			itemUid,
			depth,
		],
	);
	const state = useStudioGraphQuery(query);
	return {
		depth,
		search,
		searchQuery,
		depthOptions: Array.from(
			{
				length: 12,
			},
			(_, index) => ({
				value: String(index + 1),
				label: `Up to ${index + 1} ${index === 0 ? "step" : "steps"}`,
			}),
		),
		state,
		changeDepthFn: setDepthFn,
		changeSearchFn: setSearchFn,
	};
};
