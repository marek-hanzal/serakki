import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
// @vitest-environment jsdom
import { createFixtureFn } from "~test/item-authoring/support/itemRouterFixture";
import { useParams, useSearch } from "@tanstack/react-router";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useItemFormNavigation } from "~studio/item-authoring/ui/useItemFormNavigation";

let current: useItemFormNavigation.Output;
const Probe = () => {
	const p = useStudioProject();
	const search = useSearch({
		strict: false,
	});
	const { itemUid, sectionId } = useParams({
		strict: false,
	});
	const initialItem = p.config.itemById.get(
		itemUid === undefined ? U.water : IdKeySchema.parse(itemUid),
	);
	if (initialItem === undefined) throw new Error("Missing Item.");
	current = useItemFormNavigation({
		projectId: p.projectId,
		item: initialItem,
		isNew: false,
		sectionId: sectionId === "production" ? "production" : "identity",
		seed: {},
		selection: {
			productionUid: search.productionUid,
			counterUid: search.counterUid,
		},
	});
	return null;
};
const pathFn = (id = "view-a", uid: number = U.water) => `/studio/${id}/items/${uid}/form/identity`;
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
it("returns Save and Discard to the View of the same section with only the selection it reads", async () => {
	fixture = await createFixtureFn({
		initialPath:
			pathFn().replace("/identity", "/production") + "?productionUid=6001&counterUid=7001",
		formViewFn: () => <Probe />,
	});
	const f = fixture;
	const atom = StudioProjectAtom("view-a");
	const p = RendererAtomRegistry.get(atom);
	if (!p) throw Error("Missing project.");
	await act(async () =>
		RendererAtomRegistry.set(atom, {
			replacement: {
				...p,
				revision: 2,
			},
		}),
	);
	expect(current.detailLocation.pathname).toBe(
		`/studio/view-a/items/${U.water}/detail/production`,
	);
	expect(current.detailLocation.search).toEqual({
		counterUid: 7001,
	});
	await act(async () => current.discardFn());
	expect(f.router.state.location.pathname).toBe(
		`/studio/view-a/items/${U.water}/detail/production`,
	);
	expect(f.router.state.location.search).toEqual({
		counterUid: 7001,
	});
});
