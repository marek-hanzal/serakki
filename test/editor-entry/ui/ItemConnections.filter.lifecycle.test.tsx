// @vitest-environment jsdom
import { createFixtureFn } from "~test/item-authoring/ui/ItemListView.shortcuts.test/fixture";
import { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn";
import type { ConnectionsSection } from "~/item-authoring/ui/ConnectionsSection";
let current: ComponentProps<typeof ConnectionsSection>;
vi.mock("~/item-authoring/ui/ConnectionsSection", () => ({
	ConnectionsSection: (props: ComponentProps<typeof ConnectionsSection>) => {
		current = props;
		return null;
	},
}));
const View = createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn(
	"/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
).component;
const pathFn = (id = "view-a", uid = "water") =>
	`/desktop/studio/${id}/editor/items/${uid}/detail/connections`;
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
const mountFn = async () => {
	fixture = await createFixtureFn({
		initialPath: pathFn(),
		detailViewFn: () => <View />,
	});
	for (const id of [
		"view-a",
		"view-b",
	]) {
		const atom = EditorProjectAtom(id);
		const p = RendererAtomRegistry.get(atom);
		const item = p?.config.itemById.get("water");
		if (!p || !item) throw Error("Missing Item.");
		await act(async () =>
			RendererAtomRegistry.set(atom, {
				replacement: {
					...p,
					config: {
						...p.config,
						itemById: new Map([
							...p.config.itemById,
							[
								"stone",
								{
									...item,
									uid: "stone",
								},
							],
						]),
					},
				},
			}),
		);
	}
	return fixture;
};
it.each([
	"exit",
	"refresh",
] as const)("rejects old Connections filters during %s", async (kind) => {
	const f = await mountFn();
	const oldFn = current.onFilterChangeFn;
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
		oldFn("inputs");
	});
	const before = f.router.state.location.search;
	await act(async () => gate.resolve());
	await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
	await act(async () => oldFn("inputs"));
	expect(before).not.toHaveProperty("filter", "inputs");
	expect(f.router.state.location.search).not.toHaveProperty("filter", "inputs");
	await act(async () => current.onFilterChangeFn("produces"));
	expect(f.router.state.location.search).toHaveProperty("filter", "produces");
});
it("keeps old Item/project/section callbacks retired through round trips", async () => {
	const f = await mountFn();
	const oldFn = current.onFilterChangeFn;
	for (const next of [
		pathFn("view-a", "stone"),
		pathFn("view-b", "water"),
		pathFn().replace("connections", "identity"),
		pathFn(),
	]) {
		await f.navigateFn(next);
		await act(async () => oldFn("inputs"));
		expect(f.router.state.location.pathname).toBe(next);
		expect(f.router.state.location.search).not.toHaveProperty("filter", "inputs");
	}
});
it("rejects filter replacement held in native history after another Item wins", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<boolean>();
	const heldFn = vi.fn();
	const stopFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) => {
			if (!nextLocation.href.includes("filter=inputs")) return false;
			heldFn();
			return gate.promise;
		},
	});
	await act(async () => current.onFilterChangeFn("inputs"));
	await vi.waitFor(() => expect(heldFn).toHaveBeenCalledOnce());
	await f.navigateFn(pathFn("view-a", "stone"));
	await act(async () => gate.resolve(false));
	await vi.waitFor(() => expect(f.router.state.status).toBe("idle"));
	expect(f.router.state.location.pathname).toBe(pathFn("view-a", "stone"));
	expect(f.router.state.location.search).not.toHaveProperty("filter", "inputs");
	stopFn();
});
