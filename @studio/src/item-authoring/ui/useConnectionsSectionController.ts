import { useCallback, useMemo, useState } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import type { useStudioSelectController } from "~studio/studio-control/ui/useStudioSelectController";
import { readItemConnectionCountsFn } from "~studio/graph/fn/readItemConnectionCountsFn";
import { readItemConnectionQueryFn } from "~studio/graph/fn/readItemConnectionQueryFn";
import type { ItemConnectionFilterSchema } from "~studio/graph/schema/ItemConnectionFilterSchema";
import { useStudioGraphQuery } from "~studio/graph/ui/useStudioGraphQuery";
import { type StudioGraphQueryState } from "~studio/graph/type/StudioGraphQueryState";
import { readItemSearchTermsFn } from "~studio/item-definition/fn/readItemSearchTermsFn";

export namespace useConnectionsSectionController {
	export interface Props {
		readonly filter: ItemConnectionFilterSchema.Type;
		readonly itemUid: number;
	}
	export interface Output {
		readonly counterpart: string;
		readonly countLabel: string;
		readonly searchOptions: readonly StudioSearchOption<string>[];
		readonly filterOptions: readonly useStudioSelectController.Option<ItemConnectionFilterSchema.Type>[];
		readonly state: StudioGraphQueryState;
		readonly chooseCounterpartFn: (nodeId: string) => void;
		readonly changeSearchFn: (text: string) => void;
	}
}

const Filters = [
	{
		label: "All relationships",
		value: "all",
	},
	{
		label: "Applies to",
		value: "applies-to",
	},
	{
		label: "Receives from",
		value: "receives-from",
	},
	{
		label: "Required by",
		value: "required-by",
	},
	{
		label: "Inputs",
		value: "inputs",
	},
	{
		label: "Produces",
		value: "produces",
	},
	{
		label: "Produced by",
		value: "produced-by",
	},
	{
		label: "Rule references",
		value: "references",
	},
	{
		label: "Referenced by rules",
		value: "referenced-by",
	},
] as const;

/** Owns counterpart intent and projects the two bounded graph reads without mirroring their state. */
export const useConnectionsSectionController = ({
	filter,
	itemUid,
}: useConnectionsSectionController.Props): useConnectionsSectionController.Output => {
	const project = useStudioProject();

	const [selection, setSelectionFn] = useState({
		itemUid,
		nodeId: "",
	});
	const counterpart = selection.itemUid === itemUid ? selection.nodeId : "";
	const countQuery = useMemo(
		() => ({
			...readItemConnectionQueryFn(itemUid, "all", counterpart || undefined),
			detail: "summary" as const,
			limit: 1000,
		}),
		[
			itemUid,
			counterpart,
		],
	);
	const countState = useStudioGraphQuery(countQuery);
	const counts = useMemo(
		() =>
			countState.status === "ready"
				? readItemConnectionCountsFn(itemUid, countState.result.edges)
				: undefined,
		[
			itemUid,
			countState,
		],
	);
	const query = useMemo(
		() => readItemConnectionQueryFn(itemUid, filter, counterpart || undefined),
		[
			itemUid,
			filter,
			counterpart,
		],
	);
	const state = useStudioGraphQuery(query);
	const countLabelFn = (category: ItemConnectionFilterSchema.Type): string => {
		// A complete selected query is exact even when the broader count query is partial.
		if (category === filter && state.status === "ready" && !state.result.truncated)
			return String(state.result.edges.length);
		if (countState.status === "ready" && counts !== undefined) {
			const count =
				category === filter && state.status === "ready"
					? Math.max(counts[category], state.result.edges.length)
					: counts[category];
			return `${countState.result.truncated ? "≥" : ""}${count}`;
		}
		if (category === filter && state.status === "ready") return `≥${state.result.edges.length}`;
		return countState.status === "loading" ? "…" : "—";
	};
	const searchOptions = useMemo(() => {
		const options = new Map<string, StudioSearchOption<string>>();
		for (const item of project.config.itemById.values())
			options.set(`item:${item.uid}`, {
				id: `item:${item.uid}`,
				label: item.title,
				...readItemSearchTermsFn(item),
			});
		for (const space of project.config.spaces ?? [])
			options.set(`space:${space.uid}`, {
				id: `space:${space.uid}`,
				label: `Space · ${space.title}`,
				terms: [
					space.uid,
					space.title,
				],
			});
		if (state.status === "ready")
			for (const node of state.result.nodes)
				if (!options.has(node.id))
					options.set(node.id, {
						id: node.id,
						label: node.title,
						terms: [
							node.id,
							node.title,
						],
					});
		return [
			...options.values(),
		];
	}, [
		project.config.itemById,
		project.config.spaces,
		state,
	]);
	const chooseCounterpartFn = useCallback(
		(nodeId: string) =>
			setSelectionFn({
				itemUid,
				nodeId,
			}),
		[
			itemUid,
		],
	);
	const changeSearchFn = useCallback(
		(text: string) => {
			if (text.length === 0) chooseCounterpartFn("");
		},
		[
			chooseCounterpartFn,
		],
	);
	return {
		counterpart,
		countLabel: countLabelFn(filter),
		searchOptions,
		filterOptions: Filters.map((option) => ({
			value: option.value,
			label: option.label,
			trailingLabel: countLabelFn(option.value),
		})),
		state,
		chooseCounterpartFn,
		changeSearchFn,
	};
};
