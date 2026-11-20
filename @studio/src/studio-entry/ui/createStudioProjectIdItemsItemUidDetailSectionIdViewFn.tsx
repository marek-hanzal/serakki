import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { ItemLogicDetail } from "~studio/item-authoring/ui/ItemLogicDetail";
import { LightingDetail } from "~studio/item-authoring/ui/LightingDetail";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { ArtworkDetail } from "~studio/item-authoring/ui/ArtworkDetail";
import { TimerDetail } from "~studio/item-authoring/ui/TimerDetail";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { ItemChain } from "~studio/item-chain/ui/ItemChain";
import { InteractionsCollectionDetail } from "~studio/item-authoring/ui/InteractionsCollectionDetail";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { useStudioCatalogNavigation } from "~studio/studio-entry/ui/useStudioCatalogNavigation";
import { ConnectionsSection } from "~studio/item-authoring/ui/ConnectionsSection";
import { DeleteSection } from "~studio/item-authoring/ui/DeleteSection";
import { IdentityDetail } from "~studio/item-authoring/ui/IdentityDetail";
import { GroupsDetail } from "~studio/item-authoring/ui/GroupsDetail";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import { ProductionDetail } from "~studio/item-authoring/ui/ProductionDetail";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
import { useItemByUid } from "~studio/item-authoring/ui/useItemByUid";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { ProjectNotes } from "~studio/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";

export const createStudioProjectIdItemsItemUidDetailSectionIdViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/_app/studio/$projectId/items/$itemUid/detail/$sectionId"
			| "/studio-demo/studio/$projectId/items/$itemUid/detail/$sectionId"
		>,
	) => {
		const ItemNotes = ({ itemUid }: { readonly itemUid: number }) => {
			const project = useStudioProject();
			const collection = useProjectNotes(project.projectId);
			return (
				<ProjectNotes
					defaultResourceUids={[]}
					collection={collection}
					notes={collection.notes.filter((note) => note.itemUids.includes(itemUid))}
					requiredCurrentItemUid={itemUid}
					defaultItemUids={[
						itemUid,
					]}
				/>
			);
		};
		return {
			component: () => {
				const { projectId, itemUid, sectionId } = getRouteApi(routeId).useParams();
				const search = getRouteApi(routeId).useSearch();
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
				const item = useItemByUid(itemUid);
				const section = readSectionIdFn(sectionId);
				if (section === "notes")
					return (
						<ItemNotes
							key={itemUid}
							itemUid={itemUid}
						/>
					);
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
										from: router.routesById[routeId].fullPath,
										search: (current) => ({
											...current,
											interaction,
										}),
									}),
								)
							}
						/>
					))
					.with("chain", () => {
						return <ItemChain itemUid={item.uid} />;
					})
					.with("paths", () => {
						return (
							<ItemChain
								itemUid={item.uid}
								view="paths"
							/>
						);
					})
					.with("connections", () => {
						const filter = search.filter ?? "all";
						return (
							<ConnectionsSection
								filter={filter}
								itemUid={item.uid}
								onFilterChangeFn={(nextFilter) =>
									navigation.replaceFn(() =>
										router.buildLocation({
											from: router.routesById[routeId].fullPath,
											search: (current) => ({
												...current,
												filter: nextFilter,
											}),
										}),
									)
								}
							/>
						);
					})
					.with("delete", () => {
						return <DeleteSection item={item} />;
					})
					.exhaustive();
			},
		};
	},
);
