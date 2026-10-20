// @vitest-environment jsdom
import { createFixtureFn } from "./ItemListView.shortcuts.test/fixture";
import { useParams } from "@tanstack/react-router";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useItemFormNavigation } from "~/item-authoring/ui/useItemFormNavigation";

let current: useItemFormNavigation.Output;
const Probe = () => {
	const p = useEditorProject();
	const { itemUid, sectionId } = useParams({
		strict: false,
	});
	current = useItemFormNavigation({
		projectId: p.projectId,
		itemUid: itemUid ?? "water",
		isNew: false,
		sectionId: sectionId === "production" ? "production" : "identity",
	});
	return null;
};
const pathFn = (id = "view-a", uid = "water") =>
	`/desktop/studio/${id}/editor/items/${uid}/form/identity`;
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
const useItemFn = () => {
	const item = RendererAtomRegistry.get(EditorProjectAtom("view-a"))?.config.itemById.get(
		"water",
	);
	if (!item) throw Error("Missing Item.");
	return item;
};
it("preserves an own-publication Saved return and rejects held history return after replacement", async () => {
	fixture = await createFixtureFn({
		initialPath: pathFn(),
		formViewFn: () => <Probe />,
	});
	const f = fixture;
	const old = current;
	const item = useItemFn();
	const atom = EditorProjectAtom("view-a");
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
		"/desktop/studio/view-a/editor/items/water/detail/identity",
	);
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
