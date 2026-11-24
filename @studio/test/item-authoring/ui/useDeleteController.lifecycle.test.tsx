import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { mountFn, pathFn, projectFn, readFn } from "./useDeleteController.lifecycle.test/fixture";

let fixture: Awaited<ReturnType<typeof mountFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it("deletes the exact Item of the visited project and returns to its list", async () => {
	fixture = await mountFn({
		blocked: true,
	});
	const f = fixture;
	await f.navigateFn(pathFn("view-b"));
	await act(async () => readFn().openFn("force"));
	await act(async () => readFn().confirmFn());
	expect(f.deleteItemFn).toHaveBeenCalledExactlyOnceWith({
		projectId: "view-b",
		itemUid: U.water,
		force: true,
		expectedRevision: 1,
	});
	expect(projectFn().config.itemById.has(U.water)).toBe(true);
	expect(projectFn("view-b").config.itemById.has(U.water)).toBe(false);
	expect(f.router.state.location.pathname).toBe("/studio/view-b/items/list");
});

it("requires force for a referenced Item", async () => {
	fixture = await mountFn({
		blocked: true,
	});
	const f = fixture;
	await act(async () => readFn().openFn("safe"));
	expect(readFn().confirming).toBeNull();
	await act(async () => readFn().openFn("force"));
	expect(readFn().forceImpact).toContainEqual(expect.stringContaining("· Space"));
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
		await act(async () => readFn().openFn("safe"));
		await act(async () => {
			pending = readFn().confirmFn();
		});
		await vi.waitFor(() => expect(f.deleteItemFn).toHaveBeenCalledOnce());
		await f.navigateFn(pathFn("view-b"));
		expect(readFn().deleting).toBe(false);
		expect(readFn().confirming).toBeNull();
		await act(async () => readFn().openFn("safe"));
	} finally {
		await act(async () => {
			gate.resolve();
			await pending;
		});
	}
	expect(f.router.state.location.pathname).toBe(pathFn("view-b"));
	expect(readFn().confirming).toBe("safe");
	expect(readFn().error).toBeUndefined();
	expect(projectFn().config.itemById.has(U.water)).toBe(false);
	expect(projectFn("view-b").config.itemById.has(U.water)).toBe(true);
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
			nextLocation.pathname === "/studio/view-a/items/list" ? heldFn() : false,
	});
	let pending: Promise<void> | undefined;
	try {
		await act(async () => readFn().openFn("safe"));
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
	expect(projectFn().config.itemById.has(U.water)).toBe(false);
	expect(projectFn("view-b").config.itemById.has(U.water)).toBe(true);
});
