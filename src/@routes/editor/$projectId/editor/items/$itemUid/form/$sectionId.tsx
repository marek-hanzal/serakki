import { match } from "ts-pattern";
import { TimerSection } from "~/item-authoring/ui/TimerSection";
import { UnitsSection } from "~/item-authoring/ui/UnitsSection";
import { createFileRoute, getRouteApi, redirect } from "@tanstack/react-router";

import { ArtworkSection } from "~/item-authoring/ui/ArtworkSection";
import { IdentitySection } from "~/item-authoring/ui/IdentitySection";
import { MergesSection } from "~/item-authoring/ui/MergesSection";
import { ProductionSection } from "~/item-authoring/ui/ProductionSection";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";

export const Route = createFileRoute("/editor/$projectId/editor/items/$itemUid/form/$sectionId")({
	beforeLoad: ({ params }) => {
		if (readSectionsFn("form").some((section) => section.id === params.sectionId)) return;
		throw redirect({
			to: "/editor/$projectId/editor/items/$itemUid/form/$sectionId",
			params: {
				...params,
				sectionId: "identity",
			},
			search: true,
			replace: true,
		});
	},
	component: () => {
		const { sectionId } = getRouteApi(
			"/editor/$projectId/editor/items/$itemUid/form/$sectionId",
		).useParams();
		const section = readSectionIdFn(sectionId, "form");
		return match(section)
			.with("identity", () => {
				return <IdentitySection />;
			})
			.with("artwork", () => {
				return <ArtworkSection />;
			})
			.with("merges", () => {
				return <MergesSection />;
			})
			.with("lifetime", () => {
				return <TimerSection kind="lifetime" />;
			})
			.with("units", () => {
				return <UnitsSection />;
			})
			.with("interval", () => {
				return <TimerSection kind="interval" />;
			})
			.with("production", () => {
				return <ProductionSection />;
			})
			.otherwise(() => undefined);
	},
});
