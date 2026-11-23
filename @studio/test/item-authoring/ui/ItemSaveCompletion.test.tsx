// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { mountItemSaveFn } from "./ItemSaveCompletion.test/mountItemSaveFn";

let fixture: Awaited<ReturnType<typeof mountItemSaveFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});

it("returns an accepted new Item Save to Detail after canonical adoption before Board publication settles", async () => {
	fixture = await mountItemSaveFn();
	const f = fixture;
	const session = f.readSessionFn().rootRef;
	const readBackTargetFn = () =>
		f.host
			.querySelector('[data-ui="StudioItemForm"] a[data-action="go back"]')
			?.getAttribute("href");
	expect(f.readProjectFn().config.itemById.has(f.itemUid)).toBe(false);
	expect(readBackTargetFn()).toBe("/studio/view-a/items/list");
	await f.saveFn();
	await vi.waitFor(() => expect(f.publishingFn).toHaveBeenCalledOnce());
	expect(f.writeFn).toHaveBeenCalledWith(
		expect.objectContaining({
			projectId: "view-a",
			expectedRevision: 1,
			config: expect.objectContaining({
				items: expect.objectContaining({
					[f.itemUid]: expect.objectContaining({
						uid: f.itemUid,
					}),
				}),
			}),
		}),
	);
	expect(f.readProjectFn().config.itemById.get(f.itemUid)?.title).toBe("Created");
	expect(readBackTargetFn()).toBe(`/studio/view-a/items/${f.itemUid}/detail/artwork`);
	expect(f.readSessionFn().rootRef).toBe(session);
	expect(f.router.state.location.pathname).toBe(`/studio/view-a/items/${f.itemUid}/form/artwork`);
	await f.settleFn();
	expect(f.router.state.location.pathname).toBe(
		`/studio/view-a/items/${f.itemUid}/detail/artwork`,
	);
	expect(f.writeFn).toHaveBeenCalledOnce();
	expect(f.router.state.location.search).toEqual({});
});

it.each([
	"section round trip",
	"replacement",
	"Exit",
] as const)(
	"settles the published creation without a Detail return after %s retires its visit",
	async (retirement) => {
		fixture = await mountItemSaveFn();
		const f = fixture;
		await f.saveFn();
		await vi.waitFor(() => expect(f.publishingFn).toHaveBeenCalledOnce());
		if (retirement === "section round trip") {
			await f.navigateFn(`/studio/view-a/items/${f.itemUid}/form/production?create=true`);
			await f.navigateFn(`/studio/view-a/items/${f.itemUid}/form/artwork?create=true`);
		} else if (retirement === "replacement") {
			await f.replaceFn();
		} else {
			await act(async () => f.exitFn());
		}
		const location = f.router.state.location;
		await f.settleFn();
		if (retirement === "Exit") {
			await act(async () => {
				await vi.waitFor(() => expect(f.isPendingFn()).toBe(false));
			});
			expect(f.leaveFn).toHaveBeenCalledOnce();
		}
		expect(f.router.state.location).toBe(location);
		expect(f.readProjectFn().config.itemById.get(f.itemUid)?.title).toBe("Created");
		expect(f.writeFn).toHaveBeenCalledOnce();
	},
);
