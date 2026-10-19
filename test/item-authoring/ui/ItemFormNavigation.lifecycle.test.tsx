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
it.each([
	"exit",
	"refresh",
] as const)(
	"rejects all Item form returns during %s and after project replacement",
	async (kind) => {
		fixture = await createFixtureFn({
			initialPath: pathFn(),
			formViewFn: () => <Probe />,
		});
		const f = fixture;
		const old = current;
		const item = useItemFn();
		const gate = Promise.withResolvers<void>();
		f.awaitIdleFn.mockImplementationOnce(async () => {
			await gate.promise;
			return {
				type: "success",
				value: undefined,
			};
		});
		await act(async () => {
			if (kind === "exit") f.exitFn();
			else f.refreshFn();
			await old.onSavedFn(item);
			await old.onInvalidSectionFn("production", []);
			await old.discardFn();
		});
		const before = f.router.state.location.pathname;
		await act(async () => gate.resolve());
		await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
		await act(async () => {
			await old.onSavedFn(item);
			await old.onInvalidSectionFn("production", []);
			await old.discardFn();
		});
		expect(before).toBe(pathFn());
		expect(f.router.state.location.pathname).toBe(pathFn());
		const oldProject = current;
		await f.navigateFn(pathFn("view-b"));
		await act(async () => {
			await oldProject.onSavedFn(item);
			await oldProject.onInvalidSectionFn("production", []);
			await oldProject.discardFn();
		});
		expect(f.router.state.location.pathname).toBe(pathFn("view-b"));
	},
);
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
