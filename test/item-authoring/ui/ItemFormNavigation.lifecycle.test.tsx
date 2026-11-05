// @vitest-environment jsdom
import { createFixtureFn } from "./ItemListView.shortcuts.test/fixture";
import { useParams, useSearch } from "@tanstack/react-router";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useItemFormNavigation } from "~/item-authoring/ui/useItemFormNavigation";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { FormProvider } from "~/item-authoring/ui/FormProvider";
import { CounterOwnerEditLink } from "~/item-authoring/ui/CounterOwnerEditLink";

let current: useItemFormNavigation.Output;
const Probe = () => {
	const p = useStudioProject();
	const search = useSearch({
		strict: false,
	});
	const { itemUid, sectionId } = useParams({
		strict: false,
	});
	const initialItem = p.config.itemById.get(itemUid ?? "water");
	if (initialItem === undefined) throw new Error("Missing Item.");
	current = useItemFormNavigation({
		projectId: p.projectId,
		item: initialItem,
		isNew: false,
		sectionId: sectionId === "production" ? "production" : "identity",
		productionUid: search.productionUid,
		influenceUid: search.influenceUid,
	});
	return null;
};
const pathFn = (id = "view-a", uid = "water") => `/desktop/studio/${id}/items/${uid}/form/identity`;
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
const useItemFn = () => {
	const item = RendererAtomRegistry.get(StudioProjectAtom("view-a"))?.config.itemById.get(
		"water",
	);
	if (!item) throw Error("Missing Item.");
	return item;
};
it("preserves an own-publication Saved return and rejects held history return after replacement", async () => {
	fixture = await createFixtureFn({
		initialPath:
			pathFn().replace("/identity", "/production") +
			"?productionUid=second&influenceUid=shared",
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
		"/desktop/studio/view-a/items/water/detail/production",
	);
	expect(f.router.state.location.search).toMatchObject({
		productionUid: "second",
		influenceUid: "shared",
	});
	await f.navigateFn(
		pathFn().replace("/identity", "/production") + "?productionUid=second&influenceUid=shared",
	);
	await act(async () => current.discardFn());
	expect(f.router.state.location.search).toMatchObject({
		productionUid: "second",
		influenceUid: "shared",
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

it("keeps a pending destination when a Counter edit link remains in the old Item form", async () => {
	const gate = Promise.withResolvers<void>();
	const LinkProbe = () => {
		const project = useStudioProject();
		const item = project.config.itemById.get("water");
		if (item === undefined) throw new Error("Missing Item.");
		const controller = useFormController({
			initialItem: item,
			isNew: false,
			onInvalidSectionFn: () => undefined,
		});
		return (
			<FormProvider
				value={{
					...controller,
					isNew: false,
				}}
			>
				<CounterOwnerEditLink
					itemUid={item.uid}
					counterUid="energy"
				/>
			</FormProvider>
		);
	};
	fixture = await createFixtureFn({
		initialPath: pathFn().replace("/identity", "/production"),
		formViewFn: () => <LinkProbe />,
		outsideLoaderFn: () => gate.promise,
	});
	const f = fixture;
	const linkFn = () => {
		const link = f.host.querySelector<HTMLAnchorElement>(
			'[data-action="edit counter energy on item water"]',
		);
		if (link === null) throw new Error("Missing Counter edit link.");
		return link;
	};
	await act(async () => linkFn().click());
	expect(f.router.state.location.pathname).toBe(
		"/desktop/studio/view-a/items/water/form/identity",
	);
	expect(f.router.state.location.search).toMatchObject({
		counterUid: "energy",
	});
	await f.navigateFn(pathFn().replace("/identity", "/production"));
	let pending!: Promise<void>;
	await act(async () => {
		pending = f.router.navigate({
			href: "/outside",
		});
	});
	try {
		await vi.waitFor(() => expect(f.router.state.location.pathname).toBe("/outside"));
		expect(linkFn().isConnected).toBe(true);
		await act(async () => linkFn().click());
		expect(f.router.state.location.pathname).toBe("/outside");
	} finally {
		gate.resolve();
		await act(async () => pending);
	}
	expect(f.router.state.location.pathname).toBe("/outside");
});
