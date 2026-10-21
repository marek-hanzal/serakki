import { useCallback, useMemo, useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { StudioSearchOption } from "~/studio-control/type/StudioSearchOption";
import type { useStudioSelectController } from "~/studio-control/ui/useStudioSelectController";
import { readItemConnectionCountsFn } from "~/graph/fn/readItemConnectionCountsFn";
import { readItemConnectionQueryFn } from "~/graph/fn/readItemConnectionQueryFn";
import type { ItemConnectionFilterSchema } from "~/graph/schema/ItemConnectionFilterSchema";
import { useStudioGraphQuery } from "~/graph/ui/useStudioGraphQuery";
import { type StudioGraphQueryState } from "~/graph/type/StudioGraphQueryState";
import { readItemSearchTermsFn } from "~/item-definition/fn/readItemSearchTermsFn";
import { useTranslator } from "~/translation/ui/useTranslator";

export namespace useConnectionsSectionController {
	export interface Props {
		readonly filter: ItemConnectionFilterSchema.Type;
		readonly itemUid: string;
	}
	export interface Output {
		readonly counterpart: string;
		readonly countLabel: string;
		readonly searchOptions: readonly StudioSearchOption[];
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
		label: "Merges into",
		value: "merges-into",
	},
	{
		label: "Accepts merge from",
		value: "accepts-merge",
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
	const translator = useTranslator();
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
		const options = new Map<string, StudioSearchOption>();
		for (const item of project.config.itemById.values())
			options.set(`item:${item.uid}`, {
				id: `item:${item.uid}`,
				label: item.title,
				...readItemSearchTermsFn(item),
			});
		for (const template of project.config.templates ?? [])
			options.set(`template:${template.uid}`, {
				id: `template:${template.uid}`,
				label: `${translator.textFn("Template")} · ${template.title}`,
				terms: [
					template.uid,
					template.title,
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
		project.config.templates,
		state,
		translator,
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
			label: translator.textFn(option.label),
			trailingLabel: countLabelFn(option.value),
		})),
		state,
		chooseCounterpartFn,
		changeSearchFn,
	};
};
