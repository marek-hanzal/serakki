// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

import { mountStudioFn, studioFixtureLayer } from "./MyStudioNew.test/fixture";

vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "/workshop.svg",
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runPromise(RendererRuntime.installFx(studioFixtureLayer)));
afterAll(() => RendererRuntime.dispose());

it("creates once, retries canceled Studio opening and retries only listing after accepted creation", async () => {
	const fixture = await mountStudioFn("/my/studio/home");
	const blockedFn = vi.fn();
	const stopFn = fixture.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) => {
			if (nextLocation.pathname !== "/my/studio/new-workshop/items/list") return false;
			blockedFn();
			return true;
		},
	});
	try {
		const link = fixture.container.querySelector('[data-ui="StudioProjectCreate"]');
		if (!(link instanceof HTMLAnchorElement)) throw new Error("Create link missing.");
		await act(async () => link.click());
		expect(fixture.router.state.location.pathname).toBe("/my/studio/new");
		const form = await vi.waitFor(() => fixture.readFormFn());
		await act(async () => form.requestSubmit());
		expect(fixture.creates).not.toHaveBeenCalled();
		await fixture.fillProjectIdFn("new-workshop");
		let releaseFn = () => {};
		fixture.control.beforeCreateFx = Effect.promise(
			() =>
				new Promise<void>((resolveFn) => {
					releaseFn = resolveFn;
				}),
		);
		fixture.control.failAfterCreate = true;
		const back = fixture.container.querySelector('[data-action="return to studio home"]');
		if (!(back instanceof HTMLAnchorElement)) throw new Error("Return link missing.");
		await act(async () => {
			form.requestSubmit();
			form.requestSubmit();
			back.click();
		});
		expect(fixture.creates).toHaveBeenCalledExactlyOnceWith("new-workshop");
		expect(fixture.router.state.location.pathname).toBe("/my/studio/new");
		expect(fixture.readInputFn().disabled).toBe(true);
		await act(async () => releaseFn());
		await vi.waitFor(() => expect(blockedFn).toHaveBeenCalledOnce());
		const retry = form.querySelector('button[type="submit"]');
		if (!(retry instanceof HTMLButtonElement)) throw new Error("Submit missing.");
		await vi.waitFor(() => expect(retry.disabled).toBe(false));
		expect(fixture.router.state.location.pathname).toBe("/my/studio/new");
		expect(fixture.readInputFn().value).toBe("new-workshop");
		expect(fixture.readInputFn().disabled).toBe(true);
		expect(
			await Effect.runPromise(fixture.memory.readProjectFx("new-workshop")),
		).not.toBeNull();
		stopFn();
		await act(async () => {
			retry.click();
			retry.click();
		});
		await vi.waitFor(() =>
			expect(fixture.router.state.location.pathname).toBe(
				"/my/studio/new-workshop/items/list",
			),
		);
		await act(async () => {
			await fixture.router.navigate({
				to: "/my/studio/home",
			});
		});
		expect(fixture.container.querySelector('[data-ui="StudioProjectOpen"]')).toBeNull();
		fixture.control.listFails = false;
		const refresh = fixture.container.querySelector('[data-action="refresh projects"]');
		if (!(refresh instanceof HTMLButtonElement)) throw new Error("Refresh missing.");
		await act(async () => refresh.click());
		await vi.waitFor(() =>
			expect(
				fixture.container.querySelector('[data-action="open project new-workshop"]')
					?.textContent,
			).toBe("new-workshop"),
		);
		expect(fixture.creates).toHaveBeenCalledOnce();
	} finally {
		stopFn();
		await fixture.closeFn();
	}
});

it("retains rejected identities for correction without poisoning later creation", async () => {
	const fixture = await mountStudioFn();
	try {
		await Effect.runPromise(
			createFreshProjectFx("existing-workshop").pipe(
				Effect.provideService(ProjectRepository, fixture.memory),
			),
		);
		await fixture.fillProjectIdFn("   ");
		await act(async () => fixture.readFormFn().requestSubmit());
		await vi.waitFor(() => expect(fixture.readInputFn().disabled).toBe(false));
		expect(fixture.readInputFn().value).toBe("   ");
		expect(fixture.creates).not.toHaveBeenCalled();
		await fixture.fillProjectIdFn("existing-workshop");
		await act(async () => fixture.readFormFn().requestSubmit());
		await vi.waitFor(() => expect(fixture.readInputFn().dataset.uiInvalid).toBe("true"));
		expect(fixture.readInputFn().value).toBe("existing-workshop");
		expect(fixture.router.state.location.pathname).toBe("/my/studio/new");
		await fixture.fillProjectIdFn("another-workshop");
		await act(async () => fixture.readFormFn().requestSubmit());
		await vi.waitFor(() =>
			expect(fixture.router.state.location.pathname).toBe(
				"/my/studio/another-workshop/items/list",
			),
		);
		expect(fixture.creates.mock.calls.map(([id]) => id)).toEqual([
			"existing-workshop",
			"another-workshop",
		]);
		expect(
			await Effect.runPromise(fixture.memory.readProjectFx("another-workshop")),
		).not.toBeNull();
	} finally {
		await fixture.closeFn();
	}
});

it("settles a departed page's accepted write without navigating its successor or replaying on revisit", async () => {
	const fixture = await mountStudioFn();
	try {
		await fixture.fillProjectIdFn("departed-workshop");
		let releaseFn = () => {};
		fixture.control.beforeCreateFx = Effect.promise(
			() =>
				new Promise<void>((resolveFn) => {
					releaseFn = resolveFn;
				}),
		);
		await act(async () => fixture.readFormFn().requestSubmit());
		await act(async () => {
			await fixture.router.navigate({
				to: "/my/hub",
			});
		});
		await act(async () => releaseFn());
		await vi.waitFor(() =>
			expect(fixture.registry.get(ProjectCatalogCommandAtom).result.waiting).toBe(false),
		);
		expect(fixture.router.state.location.pathname).toBe("/my/hub");
		expect(
			await Effect.runPromise(fixture.memory.readProjectFx("departed-workshop")),
		).not.toBeNull();
		fixture.control.beforeCreateFx = Effect.void;
		await act(async () => {
			await fixture.router.navigate({
				to: "/my/studio/new",
			});
		});
		expect(fixture.readInputFn().value).toBe("");
		expect(fixture.creates).toHaveBeenCalledOnce();
		await fixture.fillProjectIdFn("successor-workshop");
		await act(async () => fixture.readFormFn().requestSubmit());
		await vi.waitFor(() =>
			expect(fixture.router.state.location.pathname).toBe(
				"/my/studio/successor-workshop/items/list",
			),
		);
		expect(fixture.creates.mock.calls.map(([id]) => id)).toEqual([
			"departed-workshop",
			"successor-workshop",
		]);
	} finally {
		await fixture.closeFn();
	}
});
