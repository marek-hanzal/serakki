// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import {
	catalog,
	catalogIdleFn,
	gateFn,
	removeCatalogFn,
	renderFn,
	owner,
} from "../authoring-shell/ui/useStudioShellCommands.test/fixture";

it("keeps desktop Studio leave waiting for accepted catalog work before native navigation", async () => {
	const work = gateFn();
	removeCatalogFn.mockReturnValueOnce(work.promise);
	const acceptedWork = RendererRuntime.runPromise(catalog.removeFx("pending"));
	await vi.waitFor(() => expect(removeCatalogFn).toHaveBeenCalledOnce());
	const { button, router } = await renderFn({
		desktopHost: true,
	});
	try {
		await act(async () => button.click());
		await vi.waitFor(() => expect(catalogIdleFn).toHaveBeenCalledOnce());
		expect(router.state.location.pathname).toBe("/desktop/studio/project");
		expect(button.disabled).toBe(true);
		await act(async () => {
			work.resolveFn();
			await acceptedWork;
		});
		await vi.waitFor(() => expect(router.state.location.pathname).toBe("/desktop/games"));
		expect(router.state.location.search).toEqual({
			initialCollection: "projects",
		});
	} finally {
		work.resolveFn();
		await acceptedWork;
	}
});

it("rechecks a draft edited while the desktop host waits for catalog settlement", async () => {
	const work = gateFn();
	removeCatalogFn.mockReturnValueOnce(work.promise);
	const acceptedWork = RendererRuntime.runPromise(catalog.removeFx("pending"));
	await vi.waitFor(() => expect(removeCatalogFn).toHaveBeenCalledOnce());
	const { button, router, editFn } = await renderFn({
		desktopHost: true,
	});
	try {
		await act(async () => button.click());
		await vi.waitFor(() => expect(catalogIdleFn).toHaveBeenCalledOnce());
		editFn();
		await act(async () => {
			work.resolveFn();
			await acceptedWork;
		});
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		await act(async () => owner.decideFn("cancel"));
		expect(router.state.location.pathname).toBe("/desktop/studio/project");
	} finally {
		work.resolveFn();
		await acceptedWork;
	}
});

it.each([
	"project",
] as const)(
	"retires desktop host continuation on %s change while catalog work still settles",
	async (_retirement) => {
		const work = gateFn();
		removeCatalogFn.mockReturnValueOnce(work.promise);
		const acceptedWork = RendererRuntime.runPromise(catalog.removeFx("pending"));
		await vi.waitFor(() => expect(removeCatalogFn).toHaveBeenCalledOnce());
		const { button, router, replaceProjectFn } = await renderFn({
			desktopHost: true,
		});
		const navigateFn = vi.spyOn(router, "navigate");
		try {
			await act(async () => button.click());
			await vi.waitFor(() => expect(catalogIdleFn).toHaveBeenCalledOnce());
			await act(async () => {
				await replaceProjectFn();
			});
			navigateFn.mockClear();
			await act(async () => {
				work.resolveFn();
				await acceptedWork;
			});
			expect(removeCatalogFn).toHaveBeenCalledOnce();
			expect(navigateFn).not.toHaveBeenCalled();
			expect(router.state.location.pathname).toBe("/desktop/studio/successor");
		} finally {
			work.resolveFn();
			await acceptedWork;
		}
	},
);
