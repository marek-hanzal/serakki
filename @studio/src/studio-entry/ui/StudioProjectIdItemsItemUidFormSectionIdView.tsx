import { ConditionsSection } from "~studio/item-authoring/ui/ConditionsSection";
import { LightingSection } from "~studio/item-authoring/ui/LightingSection";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { TimerSection } from "~studio/item-authoring/ui/TimerSection";
import { useMemo } from "react";
import { useStudioCatalogNavigation } from "~studio/studio-entry/ui/useStudioCatalogNavigation";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { ArtworkSection } from "~studio/item-authoring/ui/ArtworkSection";
import { IdentitySection } from "~studio/item-authoring/ui/IdentitySection";
import { GroupsSection } from "~studio/item-authoring/ui/GroupsSection";
import { InteractionsSection } from "~studio/item-authoring/ui/InteractionsSection";
import { ProductionSection } from "~studio/item-authoring/ui/ProductionSection";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";

const routeId = "/_app/studio/$projectId/items/$itemUid/form/$sectionId";
const route = getRouteApi(routeId);

export const StudioProjectIdItemsItemUidFormSectionIdView = createClientOnlyFn(() => {
	const { projectId, itemUid, sectionId } = route.useParams();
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
	const section = readSectionIdFn(sectionId, "form");
	return match(section)
		.with("identity", () => {
			return <IdentitySection />;
		})
		.with("artwork", () => {
			return <ArtworkSection />;
		})
		.with("lighting", () => <LightingSection />)
		.with("groups", () => <GroupsSection />)
		.with("apply", "receive", (direction) => (
			<InteractionsSection
				direction={direction}
				onSelectedIndexChangeFn={(interaction) =>
					navigation.replaceFn(() =>
						router.buildLocation({
							from: "/studio/$projectId/items/$itemUid/form/$sectionId",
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
		.with("interval", () => {
			return <TimerSection />;
		})
		.with("conditions", () => <ConditionsSection />)
		.with("production", () => {
			return <ProductionSection />;
		})
		.otherwise(() => undefined);
});
