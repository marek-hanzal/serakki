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
						const targetId = merge.target.itemUid;
						return `Merge ${index + 1} — ${project.config.itemById.get(targetId)?.title || targetId}`;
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
								({ target }) => target.itemUid,
							)
							.otherwise(({ space }) => readSpaceDestinationLabelFn(space)),
						merges[index].action,
						merges[index].effect,
					]}
					itemRelatedSearchTermsFn={(index) =>
						readCapabilityRelatedTermsFn(merges[index], project.config)
					}
					label="Merges"
					navigationCard
				>
					{(index) => (
						<MergeDetail
							itemUid={item.uid}
							index={index}
							merge={merges[index]}
						/>
					)}
				</StudioCollectionSelector>
			)}
		</div>
	);
};
