import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
// @vitest-environment jsdom
import { createFixtureFn } from "./ItemListView.shortcuts.test/fixture";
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
		productionUid: search.productionUid,
	});
	return null;
};
const pathFn = (id = "view-a", uid: number = U.water) =>
	`/desktop/studio/${id}/items/${uid}/form/identity`;
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
const useItemFn = () => {
	const item = RendererAtomRegistry.get(StudioProjectAtom("view-a"))?.config.itemById.get(
		U.water,
	);
	if (!item) throw Error("Missing Item.");
	return item;
};
it("preserves an own-publication Saved return and rejects held history return after replacement", async () => {
	fixture = await createFixtureFn({
		initialPath: pathFn().replace("/identity", "/production") + "?productionUid=6001",
		formViewFn: () => <Probe />,
	});
	const f = fixture;
	const old = current;
	const item = useItemFn();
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
	await act(async () => old.onSavedFn(item));
	expect(f.router.state.location.pathname).toBe(
		`/desktop/studio/view-a/items/${U.water}/detail/production`,
	);
	expect(f.router.state.location.search).toMatchObject({
		productionUid: 6001,
	});
	await f.navigateFn(pathFn().replace("/identity", "/production") + "?productionUid=6001");
	await act(async () => current.discardFn());
	expect(f.router.state.location.search).toMatchObject({
		productionUid: 6001,
	});
	await f.navigateFn(pathFn());
	const gate = Promise.withResolvers<boolean>();
	const heldFn = vi.fn();
	const releaseFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) => {
			if (!nextLocation.pathname.includes("/detail/")) return false;
			heldFn();
			return gate.promise;
		},
	});
	let pending!: Promise<void>;
	await act(async () => {
		pending = current.onSavedFn(item);
	});
	await vi.waitFor(() => expect(heldFn).toHaveBeenCalledOnce());
	await f.navigateFn(pathFn("view-b"));
	await act(async () => {
		gate.resolve(false);
		await pending;
	});
	expect(f.router.state.location.pathname).toBe(pathFn("view-b"));
	releaseFn();
});
