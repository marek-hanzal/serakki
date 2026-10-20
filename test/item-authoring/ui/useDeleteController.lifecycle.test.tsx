// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { mountFn, pathFn, projectFn, readFn } from "./useDeleteController.lifecycle.test/fixture";

let fixture: Awaited<ReturnType<typeof mountFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it.each([
	true,
])("retires force confirmation on Item/project replacement (force: %s)", async (force) => {
	fixture = await mountFn({
		blocked: force,
	});
	const f = fixture;
	const closed = readFn();
	await act(async () => closed.openFn(force));
	const old = readFn();
	await f.navigateFn(pathFn("view-a", "stone"));
	await act(async () => {
		closed.openFn(force);
		await old.confirmFn();
	});
	expect(f.deleteItemFn).not.toHaveBeenCalled();
	expect(readFn().confirming).toBeNull();
	await act(async () => readFn().openFn(false));
	await act(async () => old.cancelFn());
	expect(readFn().confirming).toBe("safe");
	const second = readFn();
	await f.navigateFn(pathFn("view-b"));
	await act(async () => {
		await second.confirmFn();
		old.openFn(force);
	});
	expect(f.deleteItemFn).not.toHaveBeenCalled();
	expect(readFn().confirming).toBeNull();
	await act(async () => readFn().openFn(force));
	await act(async () => readFn().confirmFn());
	expect(f.deleteItemFn).toHaveBeenCalledExactlyOnceWith({
		projectId: "view-b",
		itemUid: "water",
		force,
		expectedRevision: 1,
	});
	expect(projectFn().config.itemById.has("water")).toBe(true);
	expect(projectFn("view-b").config.itemById.has("water")).toBe(false);
	expect(f.router.state.location.pathname).toBe("/desktop/studio/view-b/editor/items/list");
});

it("rejects canceled safe confirmation after reopening force and admits one same-tick delete", async () => {
	fixture = await mountFn();
	const f = fixture;
	await act(async () => readFn().openFn(false));
	const old = readFn();
	await act(async () => {
		old.cancelFn();
		await old.confirmFn();
	});
	expect(f.deleteItemFn).not.toHaveBeenCalled();
	await act(async () => readFn().openFn(true));
	await act(async () => {
		old.cancelFn();
		await old.confirmFn();
	});
	expect(readFn().confirming).toBe("force");
	const fresh = readFn();
	await act(async () =>
		Promise.all([
			fresh.confirmFn(),
			fresh.confirmFn(),
		]),
	);
	expect(f.deleteItemFn).toHaveBeenCalledExactlyOnceWith({
		projectId: "view-a",
		itemUid: "water",
		expectedRevision: 1,
		force: true,
	});
});

it("requires force for a referenced Item and retires the old confirmed impact after publication", async () => {
	fixture = await mountFn({
		blocked: true,
	});
	const f = fixture;
	await act(async () => readFn().openFn(false));
	expect(readFn().confirming).toBeNull();
	await act(async () => readFn().openFn(true));
	const old = readFn();
	expect(old.forceImpact.removedTemplateEntries).toHaveLength(1);
	await act(async () => {
		RendererAtomRegistry.set(EditorProjectAtom("view-a"), {
			replacement: {
				...projectFn(),
			},
		});
		await old.confirmFn();
	});
	expect(f.deleteItemFn).not.toHaveBeenCalled();
	expect(readFn().confirming).toBeNull();
	await act(async () => readFn().openFn(true));
	await act(async () => readFn().confirmFn());
	expect(f.deleteItemFn.mock.calls[0]?.[0].force).toBe(true);
});

it("settles an accepted deletion into its original project without adopting pending or navigating the successor", async () => {
	fixture = await mountFn();
	const f = fixture;
	const commitFn = f.deleteItemFn.getMockImplementation();
	if (!commitFn) throw Error("Missing commit.");
	const gate = Promise.withResolvers<void>();
	f.deleteItemFn.mockImplementationOnce(async (request) => {
		await gate.promise;
		return commitFn(request);
	});
	let pending: Promise<void> | undefined;
	try {
		await act(async () => readFn().openFn(false));
		await act(async () => {
			pending = readFn().confirmFn();
		});
		await vi.waitFor(() => expect(f.deleteItemFn).toHaveBeenCalledOnce());
		await f.navigateFn(pathFn("view-b"));
		expect(readFn().deleting).toBe(false);
		expect(readFn().confirming).toBeNull();
		await act(async () => readFn().openFn(false));
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	expect(f.router.state.location.pathname).toBe(pathFn("view-b"));
	expect(readFn().confirming).toBe("safe");
	expect(readFn().error).toBeUndefined();
	expect(projectFn().config.itemById.has("water")).toBe(false);
	expect(projectFn("view-b").config.itemById.has("water")).toBe(true);
});

it("settles publication without replaying a held return replace after newer navigation", async () => {
	fixture = await mountFn();
	const f = fixture;
	const gate = Promise.withResolvers<void>();
	const heldFn = vi.fn(async () => {
		await gate.promise;
		return false;
	});
	const stopFn = f.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) =>
			nextLocation.pathname === "/desktop/studio/view-a/editor/items/list" ? heldFn() : false,
	});
	let pending: Promise<void> | undefined;
	try {
		await act(async () => readFn().openFn(false));
		await act(async () => {
			pending = readFn().confirmFn();
		});
		await vi.waitFor(() =>
			expect({
				held: heldFn.mock.calls.length,
				error: readFn().error,
			}).toEqual({
				held: 1,
				error: undefined,
			}),
		);
		await f.navigateFn(pathFn("view-b"));
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
		stopFn();
	}
	expect(f.router.state.location.pathname).toBe(pathFn("view-b"));
	expect(projectFn().config.itemById.has("water")).toBe(false);
	expect(projectFn("view-b").config.itemById.has("water")).toBe(true);
});
