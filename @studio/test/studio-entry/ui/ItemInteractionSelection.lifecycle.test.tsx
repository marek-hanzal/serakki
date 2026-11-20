// @vitest-environment jsdom
import { createFixtureFn } from "~test/item-authoring/support/itemRouterFixture";
import { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { createStudioProjectIdItemsItemUidDetailSectionIdViewFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdViewFn";
import type { InteractionsCollectionDetail } from "~studio/item-authoring/ui/InteractionsCollectionDetail";
let current: ComponentProps<typeof InteractionsCollectionDetail>;
vi.mock("~studio/item-authoring/ui/InteractionsCollectionDetail", () => ({
	InteractionsCollectionDetail: (props: ComponentProps<typeof InteractionsCollectionDetail>) => {
		current = props;
		return null;
	},
}));
const View = createStudioProjectIdItemsItemUidDetailSectionIdViewFn(
	"/_app/studio/$projectId/items/$itemUid/detail/$sectionId",
).component;
const pathFn = (uid = 101) => `/studio/view-a/items/${uid}/detail/apply`;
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
	const atom = StudioProjectAtom("view-a");
	const project = RendererAtomRegistry.get(atom);
	const item = project?.config.itemById.get(101);
	if (!project || !item) throw Error("Missing Item.");
	await act(async () =>
		RendererAtomRegistry.set(atom, {
			replacement: {
				...project,
				config: {
					...project.config,
					itemById: new Map([
						...project.config.itemById,
						[
							102,
							{
								...item,
								uid: 102,
								conditions: [],
							},
						],
					]),
				},
			},
		}),
	);
	return fixture;
};
it("keeps an old Item interaction selection retired after returning from another Item", async () => {
	const f = await mountFn();
	const oldFn = current.onSelectedIndexChangeFn;
	for (const next of [
		pathFn(102),
		pathFn(),
	]) {
		await f.navigateFn(next);
		await act(async () => oldFn(3));
		expect(f.router.state.location.pathname).toBe(next);
		expect(f.router.state.location.search).not.toHaveProperty("interaction", 3);
	}
	await act(async () => current.onSelectedIndexChangeFn(2));
	expect(f.router.state.location.search).toHaveProperty("interaction", 2);
});
it("rejects an interaction selection held in native history after another Item wins", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<boolean>();
	const heldFn = vi.fn();
	const stopFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) => {
			if (!nextLocation.href.includes("interaction=3")) return false;
			heldFn();
			return gate.promise;
		},
	});
	await act(async () => current.onSelectedIndexChangeFn(3));
	await vi.waitFor(() => expect(heldFn).toHaveBeenCalledOnce());
	await f.navigateFn(pathFn(102));
	await act(async () => gate.resolve(false));
	await vi.waitFor(() => expect(f.router.state.status).toBe("idle"));
	expect(f.router.state.location.pathname).toBe(pathFn(102));
	expect(f.router.state.location.search).not.toHaveProperty("interaction", 3);
	stopFn();
});
