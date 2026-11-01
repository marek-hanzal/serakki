import { readSpaceDestinationLabelFn } from "~/space/fn/readSpaceDestinationLabelFn";
import { MergeOption } from "~/item-authoring/ui/MergeOption";
import { Combine } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { MergeDetail } from "~/item-authoring/ui/MergeDetail";
import { DisabledCapabilityDetail } from "~/item-authoring/ui/DisabledCapabilityDetail";
import { match, P } from "ts-pattern";
import { readSelectorLabelFn } from "~/item-definition/fn/readSelectorLabelFn";

/** Shows one authored merge selected from the complete collection. */
export const MergesCollectionDetail = ({ item }: { readonly item: ItemSchema.Type }) => {
	const project = useStudioProject();

	const merges = item.merge ?? [];
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="StudioItemMergesCollectionDetail"
		>
			{merges.length === 0 ? (
				<DisabledCapabilityDetail
					capability="merges"
					itemUid={item.uid}
					title="No merges for this item"
					summary="Define what happens when this item is dropped onto another."
					size="large"
					actionLabel="Enable"
					icon={Combine}
				/>
			) : (
				<StudioCollectionSelector
					key={item.uid}
					count={merges.length}
					itemLabelFn={(index) => {
						const merge = merges[index];
						if (merge.action === "space")
							return readSpaceDestinationLabelFn(merge.space, project.config.spaces);
						return `Merge ${index + 1} — ${readSelectorLabelFn({
							selector: merge.target,
							items: project.config.itemById,
						})}`;
					}}
					renderItemContentFn={(index, label) => (
						<MergeOption
							label={label}
							merge={merges[index]}
							items={project.config.itemById}
						/>
					)}
					itemSearchTermsFn={(index) => [
						match(merges[index])
							.with(
								{
									target: P.any,
								},
								({ target }) =>
									readSelectorLabelFn({
										selector: target,
										items: project.config.itemById,
									}),
							)
							.otherwise(({ space }) => readSpaceDestinationLabelFn(space)),
						merges[index].action,
						merges[index].effect,
					]}
					itemRelatedSearchTermsFn={(index) =>
						readCapabilityRelatedTermsFn(merges[index], project.config, item)
					}
					label="Merges"
					navigationCard
				>
					{(index) => (
						<MergeDetail
							item={item}
							index={index}
							merge={merges[index]}
						/>
					)}
				</StudioCollectionSelector>
			)}
		</div>
	);
};
