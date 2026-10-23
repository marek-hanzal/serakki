// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import type { buildAndSaveStudioProjectFx } from "~/studio-build/fx/buildAndSaveStudioProjectFx";
import { createDirectoryHarnessFn } from "~test/browser/fx/saveDirectoryFx.test/createDirectoryHarnessFn";
import { mountStudioFn, studioFixtureLayer } from "./MyStudioNew.test/fixture";

const downloads = vi.hoisted(() => ({
	saveFx: vi.fn<typeof buildAndSaveStudioProjectFx>(),
}));
vi.mock("~/studio-build/fx/buildAndSaveStudioProjectFx", () => ({
	buildAndSaveStudioProjectFx: downloads.saveFx,
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "/workshop.svg",
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runPromise(RendererRuntime.installFx(studioFixtureLayer)));
afterAll(() => RendererRuntime.dispose());

it("keeps Workshop actions behind a pending departure and restores them on native Back", async () => {
	const fixture = await mountStudioFn("/my/studio/home", [
		"keep",
	]);
	const departure = Promise.withResolvers<void>();
	const hub = fixture.router.routesById["/my/hub"];
	hub.options.loader = () => departure.promise;
	fixture.router.update({
		defaultPendingMs: 1000,
	});
	const home = fixture.container.querySelector('[data-ui="MyStudioHome"]');
	const catalog = fixture.registry.get(ProjectCatalogAtom);
	const actionFn = (action: string) => {
		const control = fixture.container.querySelector(`[data-action="${action}"]`);
		if (!(control instanceof HTMLElement)) throw new Error(`Missing ${action}.`);
		return control;
	};
	try {
		await act(async () => {
			void fixture.router.navigate({
				to: "/my/hub",
			});
			// Invoke the still-visible controls before React has projected the pending state.
			actionFn("create project").click();
			actionFn("open project keep").click();
			actionFn("refresh projects").click();
		});
		expect(fixture.router.state.location.pathname).toBe("/my/hub");
		expect(fixture.router.state.status).toBe("pending");
		expect(fixture.registry.get(ProjectCatalogAtom)).toBe(catalog);
		expect(fixture.container.querySelector('[data-ui="MyStudioHome"]')).toBe(home);
		expect(actionFn("refresh projects")).toHaveProperty("disabled", true);
		expect(actionFn("create project").dataset.uiDisabled).toBe("true");
		expect(actionFn("open project keep").dataset.uiDisabled).toBe("true");

		await act(async () => fixture.router.history.back());
		await vi.waitFor(() => expect(fixture.router.state.status).toBe("idle"));
		expect(fixture.container.querySelector('[data-ui="MyStudioHome"]')).toBe(home);
		expect(actionFn("refresh projects")).toHaveProperty("disabled", false);
		await act(async () => actionFn("refresh projects").click());
		await vi.waitFor(() =>
			expect(actionFn("refresh projects")).toHaveProperty("disabled", false),
		);
		expect(fixture.registry.get(ProjectCatalogAtom)).not.toBe(catalog);
		await act(async () => actionFn("create project").click());
		await vi.waitFor(() => expect(fixture.readFormFn()).not.toBeNull());
		expect(fixture.creates).not.toHaveBeenCalled();
		expect(fixture.deletes).not.toHaveBeenCalled();
	} finally {
		await act(async () => departure.resolve());
		await fixture.closeFn();
	}
});

it("confirms the Workshop's exact project and keeps its accepted deletion final after a failed listing", async () => {
	const fixture = await mountStudioFn("/my/studio/home", [
		"keep",
		"remove",
	]);
	const deletion = Promise.withResolvers<void>();
	const buttonFn = (action: string) => {
		const button = fixture.container.querySelector(`[data-action="${action}"]`);
		if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing ${action}.`);
		return button;
	};
	try {
		const remove = buttonFn("delete project remove");
		expect(remove.closest("a")).toBeNull();
		await act(async () => remove.click());
		expect(fixture.router.state.location.pathname).toBe("/my/studio/home");
		expect(fixture.deletes).not.toHaveBeenCalled();
		expect(
			fixture.container.querySelector('[data-ui="StudioProjectDeleteDialog"]')?.textContent,
		).toContain("remove");
		await act(async () => buttonFn("cancel project deletion").click());
		expect(fixture.deletes).not.toHaveBeenCalled();

		fixture.control.beforeDeleteFx = Effect.promise(() => deletion.promise);
		fixture.control.failAfterDelete = true;
		await act(async () => remove.click());
		await act(async () => {
			buttonFn("confirm project deletion").click();
			buttonFn("confirm project deletion").click();
			buttonFn("cancel project deletion").click();
		});
		expect(fixture.deletes).toHaveBeenCalledExactlyOnceWith("remove");
		expect(buttonFn("confirm project deletion").disabled).toBe(true);
		expect(buttonFn("cancel project deletion").disabled).toBe(true);
		expect(buttonFn("delete project keep").disabled).toBe(true);
		expect(await Effect.runPromise(fixture.memory.readProjectFx("remove"))).not.toBeNull();

		await act(async () => deletion.resolve());
		await vi.waitFor(() =>
			expect(
				fixture.container.querySelector('[data-ui="StudioProjectDeleteDialog"]'),
			).toBeNull(),
		);
		expect(await Effect.runPromise(fixture.memory.readProjectFx("remove"))).toBeNull();
		expect(await Effect.runPromise(fixture.memory.readProjectFx("keep"))).not.toBeNull();
		expect(fixture.container.querySelector('[data-action="open project remove"]')).toBeNull();
		expect(fixture.container.querySelector('[data-action="open project keep"]')).not.toBeNull();
		fixture.control.listFails = false;
		await act(async () => buttonFn("refresh projects").click());
		await vi.waitFor(() => expect(buttonFn("refresh projects").disabled).toBe(false));
		expect(fixture.deletes).toHaveBeenCalledOnce();
		expect(fixture.container.querySelector('[data-action="open project remove"]')).toBeNull();
	} finally {
		await act(async () => deletion.resolve());
		await fixture.closeFn();
	}
});

it("pins Workshop downloads to the clicked catalog receipt and retires stale picker and transfer completions", async () => {
	const directory = createDirectoryHarnessFn().directory;
	const selection = Promise.withResolvers<FileSystemDirectoryHandle>();
	const completion = Promise.withResolvers<{
		readonly directory: string;
		readonly files: number;
	}>();
	const pickerFn = vi.fn(() => selection.promise);
	vi.stubGlobal("showDirectoryPicker", pickerFn);
	downloads.saveFx.mockReset().mockImplementation((request) =>
		Effect.andThen(
			Effect.sync(() =>
				request.onProgressFn({
					completed: 0,
					total: 2,
				}),
			),
			Effect.promise(() => completion.promise),
		),
	);
	const fixture = await mountStudioFn("/my/studio/home", [
		"keep",
		"download",
	]);
	const downloadFn = () => {
		const button = fixture.container.querySelector(
			'[data-action="download serapack download"]',
		);
		if (!(button instanceof HTMLButtonElement)) throw new Error("Missing download action.");
		return button;
	};
	try {
		const original = downloadFn();
		expect(original.closest("a")).toBeNull();
		await act(async () => {
			original.click();
			expect(pickerFn).toHaveBeenCalledExactlyOnceWith({
				mode: "readwrite",
			});
			original.click();
		});
		expect(downloads.saveFx).not.toHaveBeenCalled();
		expect(fixture.router.state.location.pathname).toBe("/my/studio/home");
		await act(async () =>
			fixture.registry.set(ProjectCatalogAtom, {
				action: "refresh",
			}),
		);
		await act(async () => selection.resolve(directory));
		expect(downloads.saveFx).not.toHaveBeenCalled();

		await act(async () => downloadFn().click());
		expect(pickerFn).toHaveBeenCalledTimes(2);
		expect(downloads.saveFx).toHaveBeenCalledOnce();
		const request = downloads.saveFx.mock.calls[0]?.[0];
		if (request === undefined) throw new Error("Missing download request.");
		expect(request.projectId).toBe("download");
		expect(request.directory).toBe(directory);
		expect(request.isCurrentFn()).toBe(true);
		expect(downloadFn().disabled).toBe(true);
		expect(fixture.container.querySelector('[data-ui="DirectorySaveProgress"]')).not.toBeNull();
		await act(async () =>
			fixture.router.navigate({
				to: "/my/hub",
			}),
		);
		expect(request.signal.aborted).toBe(true);
		await act(async () => {
			request.onProgressFn({
				completed: 2,
				total: 2,
			});
			completion.resolve({
				directory: "download-game",
				files: 2,
			});
		});
		expect(fixture.container.querySelector('[data-ui="DirectorySaveSuccess"]')).toBeNull();
		expect(fixture.router.state.location.pathname).toBe("/my/hub");
		expect(fixture.creates).not.toHaveBeenCalled();
		expect(fixture.deletes).not.toHaveBeenCalled();
	} finally {
		await act(async () =>
			completion.resolve({
				directory: "download-game",
				files: 2,
			}),
		);
		await fixture.closeFn();
		vi.unstubAllGlobals();
	}
});
