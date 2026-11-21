import { ItemLogicDetail } from "~studio/item-authoring/ui/ItemLogicDetail";
import { LightingDetail } from "~studio/item-authoring/ui/LightingDetail";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { ArtworkDetail } from "~studio/item-authoring/ui/ArtworkDetail";
import { TimerDetail } from "~studio/item-authoring/ui/TimerDetail";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { InteractionsCollectionDetail } from "~studio/item-authoring/ui/InteractionsCollectionDetail";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";
import { DeleteSection } from "~studio/item-authoring/ui/DeleteSection";
import { IdentityDetail } from "~studio/item-authoring/ui/IdentityDetail";
import { GroupsDetail } from "~studio/item-authoring/ui/GroupsDetail";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import { ProductionDetail } from "~studio/item-authoring/ui/ProductionDetail";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";

const routeId = "/_app/studio/$projectId/items/$itemUid/detail/$sectionId";
const route = getRouteApi(routeId);

export const DetailSectionRoute = createClientOnlyFn(() => {
	const { projectId, itemUid, sectionId } = route.useParams();
	const search = route.useSearch();
	const router = useRouter();
	const routeParams = useMemo(
		() => ({
			itemUid,
			sectionId,
		}),
		[
			itemUid,
			sectionId,
		],
	);
	const navigation = useStudioCatalogNavigation({
		routeId,
		projectId,
		routeParams,
	});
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
					<ArtworkDetail
						item={item}
						layout="detail"
					/>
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
				selectedUid={search.intervalUid}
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
					selectedUid={search.productionUid}
				/>
			);
		})
		.with("apply", "receive", (direction) => (
			<InteractionsCollectionDetail
				item={item}
				direction={direction}
				selectedIndex={search.interaction}
				onSelectedIndexChangeFn={(interaction) =>
					navigation.replaceFn(() =>
						router.buildLocation({
							from: "/studio/$projectId/items/$itemUid/detail/$sectionId",
							to: ".",
							search: (current) => ({
								...current,
								interaction,
							}),
						}),
					)
				}
			/>
		))
		.with("delete", () => {
			return <DeleteSection item={item} />;
		})
		.exhaustive();
});
