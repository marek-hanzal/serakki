import { ConditionsSection } from "~studio/item-authoring/ui/ConditionsSection";
import { LightingSection } from "~studio/item-authoring/ui/LightingSection";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { TimerSection } from "~studio/item-authoring/ui/TimerSection";
import { useInteractionIndexNavigation } from "~studio/item-authoring/ui/useInteractionIndexNavigation";
import { getRouteApi } from "@tanstack/react-router";
import { ArtworkSection } from "~studio/item-authoring/ui/ArtworkSection";
import { IdentitySection } from "~studio/item-authoring/ui/IdentitySection";
import { GroupsSection } from "~studio/item-authoring/ui/GroupsSection";
import { InteractionsSection } from "~studio/item-authoring/ui/InteractionsSection";
import { ProductionSection } from "~studio/item-authoring/ui/ProductionSection";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";

const route = getRouteApi("/_app/studio/$projectId/items/$itemUid/form/$sectionId");

export const FormSectionRoute = createClientOnlyFn(() => {
	const { projectId, itemUid, sectionId } = route.useParams();
	const selectInteractionFn = useInteractionIndexNavigation({
		mode: "form",
		projectId,
		itemUid,
		sectionId,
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
				onSelectedIndexChangeFn={selectInteractionFn}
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
