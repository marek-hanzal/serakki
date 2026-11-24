import { ItemLogicDetail } from "~studio/item-authoring/ui/ItemLogicDetail";
import { LightingDetail } from "~studio/item-authoring/ui/LightingDetail";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { ArtworkDetail } from "~studio/item-authoring/ui/ArtworkDetail";
import { TimerDetail } from "~studio/item-authoring/ui/TimerDetail";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { InteractionsCollectionDetail } from "~studio/item-authoring/ui/InteractionsCollectionDetail";
import { getRouteApi } from "@tanstack/react-router";
import { DeleteSection } from "~studio/item-authoring/ui/DeleteSection";
import { IdentityDetail } from "~studio/item-authoring/ui/IdentityDetail";
import { GroupsDetail } from "~studio/item-authoring/ui/GroupsDetail";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import { ProductionDetail } from "~studio/item-authoring/ui/ProductionDetail";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";

const route = getRouteApi("/_app/studio/$projectId/items/$itemUid/detail/$sectionId");

export const DetailSectionRoute = createClientOnlyFn(() => {
	const { itemUid, sectionId } = route.useParams();
	const search = route.useSearch();
	const item = useStudioProject().config.itemById.get(itemUid);
	const section = readSectionIdFn(sectionId);
	if (item === undefined) return <NotFound uid={itemUid} />;
	return match(section)
		.with("identity", () => {
			return (
				<IdentityDetail
					item={item}
					counterUid={search.counterUid}
				/>
			);
		})
		.with("artwork", () => {
			return (
				<StudioRootCard
					className="min-h-0"
					dataUi="StudioItemArtworkDetailCard"
				>
					<ArtworkDetail item={item} />
				</StudioRootCard>
			);
		})
		.with("lighting", () => <LightingDetail item={item} />)
		.with("groups", () => (
			<GroupsDetail
				key={item.uid}
				item={item}
			/>
		))
		.with("interval", () => (
			<TimerDetail
				item={item}
				entryUid={search.entryUid}
			/>
		))
		.with("conditions", () => (
			<ItemLogicDetail
				item={item}
				selectedUid={search.conditionUid}
			/>
		))
		.with("production", () => {
			return (
				<ProductionDetail
					item={item}
					entryUid={search.entryUid}
				/>
			);
		})
		.with("apply", "receive", (direction) => (
			<InteractionsCollectionDetail
				item={item}
				direction={direction}
				entryUid={search.entryUid}
			/>
		))
		.with("delete", () => {
			return <DeleteSection item={item} />;
		})
		.exhaustive();
});
