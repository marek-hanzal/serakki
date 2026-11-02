import { RuleSetsSection } from "~/item-authoring/ui/RuleSetsSection";
import { ConditionsSection } from "~/item-authoring/ui/ConditionsSection";
import { InfluencesSection } from "~/item-authoring/ui/InfluencesSection";
import { CountersSection } from "~/item-authoring/ui/CountersSection";
import { MovesSection } from "~/item-authoring/ui/MovesSection";
import { ReactionsSection } from "~/item-authoring/ui/ReactionsSection";
import { LinesSection } from "~/item-authoring/ui/LinesSection";
import { LightingSection } from "~/item-authoring/ui/LightingSection";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { TimerSection } from "~/item-authoring/ui/TimerSection";
import { getRouteApi } from "@tanstack/react-router";
import { ArtworkSection } from "~/item-authoring/ui/ArtworkSection";
import { IdentitySection } from "~/item-authoring/ui/IdentitySection";
import { GroupsSection } from "~/item-authoring/ui/GroupsSection";
import { InteractionsSection } from "~/item-authoring/ui/InteractionsSection";
import { ProductionSection } from "~/item-authoring/ui/ProductionSection";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";

export const createStudioProjectIdItemsItemUidFormSectionIdViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/items/$itemUid/form/$sectionId"
			| "/my/studio/$projectId/items/$itemUid/form/$sectionId"
			| "/studio-demo/studio/$projectId/items/$itemUid/form/$sectionId",
	) => {
		return {
			component: () => {
				const { sectionId } = getRouteApi(routeId).useParams();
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
					.with("interactions", () => {
						return <InteractionsSection />;
					})
					.with("lifetime", () => {
						return <TimerSection kind="lifetime" />;
					})
					.with("interval", () => {
						return <TimerSection kind="interval" />;
					})
					.with("rulesets", () => <RuleSetsSection />)
					.with("conditions", () => <ConditionsSection />)
					.with("influences", () => <InfluencesSection />)
					.with("counters", () => <CountersSection />)
					.with("reactions", () => <ReactionsSection />)
					.with("moves", () => <MovesSection />)
					.with("lines", () => <LinesSection />)
					.with("production", () => {
						return <ProductionSection />;
					})
					.otherwise(() => undefined);
			},
		};
	},
);
