import { ItemLogicDetail } from "~/item-authoring/ui/ItemLogicDetail";
import { CountersDetail } from "~/item-authoring/ui/CountersDetail";
import { MovesDetail } from "~/item-authoring/ui/MovesDetail";
import { ReactionsDetail } from "~/item-authoring/ui/ReactionsDetail";
import { LinesDetail } from "~/item-authoring/ui/LinesDetail";
import { ItemDiagnostics } from "~/item-authoring/ui/ItemDiagnostics";
import { LightingDetail } from "~/item-authoring/ui/LightingDetail";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { ArtworkDetail } from "~/item-authoring/ui/ArtworkDetail";
import { LifetimeDetail } from "~/item-authoring/ui/LifetimeDetail";
import { IntervalDetail } from "~/item-authoring/ui/IntervalDetail";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { ItemChain } from "~/item-chain/ui/ItemChain";
import { InteractionsCollectionDetail } from "~/item-authoring/ui/InteractionsCollectionDetail";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { useStudioCatalogNavigation } from "~/studio-entry/ui/useStudioCatalogNavigation";
import { ConnectionsSection } from "~/item-authoring/ui/ConnectionsSection";
import { DeleteSection } from "~/item-authoring/ui/DeleteSection";
import { IdentityDetail } from "~/item-authoring/ui/IdentityDetail";
import { GroupsDetail } from "~/item-authoring/ui/GroupsDetail";
import { NotFound } from "~/item-authoring/ui/NotFound";
import { ProductionDetail } from "~/item-authoring/ui/ProductionDetail";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";
import { useItemByUid } from "~/item-authoring/ui/useItemByUid";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { ProjectNotes } from "~/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~/project-note/ui/useProjectNotes";

export const createStudioProjectIdItemsItemUidDetailSectionIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/items/$itemUid/detail/$sectionId"
			| "/my/studio/$projectId/items/$itemUid/detail/$sectionId"
			| "/studio-demo/studio/$projectId/items/$itemUid/detail/$sectionId",
	) => {
		const ItemNotes = ({ itemUid }: { readonly itemUid: string }) => {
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
					.with("diagnostics", () => <ItemDiagnostics itemUid={item.uid} />)
					.with("identity", () => {
						return <IdentityDetail item={item} />;
					})
					.with("artwork", () => {
						return (
							<StudioRootCard dataUi="StudioItemArtworkDetailCard">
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
					.with("lifetime", () => {
						return <LifetimeDetail item={item} />;
					})
					.with("interval", () => {
						return <IntervalDetail item={item} />;
					})
					.with("rulesets", () => (
						<ItemLogicDetail
							item={item}
							section="rulesets"
							selectedUid={search.ruleSetUid}
						/>
					))
					.with("conditions", () => (
						<ItemLogicDetail
							item={item}
							section="conditions"
							selectedUid={search.conditionUid}
						/>
					))
					.with("influences", () => (
						<ItemLogicDetail
							item={item}
							section="influences"
							selectedUid={search.influenceUid}
						/>
					))
					.with("lines", () => <LinesDetail item={item} />)
					.with("counters", () => (
						<CountersDetail
							item={item}
							selectedUid={search.counterUid}
						/>
					))
					.with("moves", () => (
						<MovesDetail
							item={item}
							selectedUid={search.moveUid}
						/>
					))
					.with("reactions", () => (
						<ReactionsDetail
							item={item}
							selectedUid={search.reactionUid}
						/>
					))
					.with("production", () => {
						return <ProductionDetail item={item} />;
					})
					.with("apply", "receive", (direction) => (
						<InteractionsCollectionDetail
							item={item}
							direction={direction}
							selectedIndex={search.interaction}
							onSelectedIndexChangeFn={(interaction) =>
								navigation.replaceFn(() =>
									router.buildLocation({
										from: routeId,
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
											from: routeId,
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
