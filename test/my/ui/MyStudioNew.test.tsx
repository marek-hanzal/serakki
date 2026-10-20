// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { mountStudioFn, studioFixtureLayer } from "./MyStudioNew.test/fixture";

vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "/workshop.svg",
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runPromise(RendererRuntime.installFx(studioFixtureLayer)));
afterAll(() => RendererRuntime.dispose());

it("opens creation as a route, admits only one write and retries only listing after accepted creation", async () => {
	const fixture = await mountStudioFn("/my/studio/home");
	try {
		const link = fixture.container.querySelector('[data-ui="StudioProjectCreate"]');
		if (!(link instanceof HTMLAnchorElement)) throw new Error("Create link missing.");
		await act(async () => link.click());
		expect(fixture.router.state.location.pathname).toBe("/my/studio/new");
		const form = fixture.readFormFn();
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
		await vi.waitFor(() =>
			expect(fixture.router.state.location.pathname).toBe("/my/studio/home"),
		);
		expect(fixture.container.querySelector('[data-ui="StudioProjectOpen"]')).toBeNull();
		fixture.control.listFails = false;
		const refresh = fixture.container.querySelector('[data-action="refresh projects"]');
		if (!(refresh instanceof HTMLButtonElement)) throw new Error("Refresh missing.");
		await act(async () => refresh.click());
		await vi.waitFor(() =>
			expect(
				fixture.container.querySelector('[data-action="open project new-workshop"]'),
			).not.toBeNull(),
		);
		expect(fixture.creates).toHaveBeenCalledOnce();
	} finally {
		await fixture.closeFn();
	}
});

it("retains a rejected identity for correction and admits a fresh attempt after a collision", async () => {
	const fixture = await mountStudioFn();
	try {
		await Effect.runPromise(
			createFreshProjectFx("existing-workshop").pipe(
				Effect.provideService(ProjectRepository, fixture.memory),
			),
		);
		await fixture.fillProjectIdFn("existing-workshop");
		await act(async () => fixture.readFormFn().requestSubmit());
		await vi.waitFor(() => expect(fixture.readInputFn().dataset.uiInvalid).toBe("true"));
		expect(fixture.readInputFn().value).toBe("existing-workshop");
		expect(fixture.router.state.location.pathname).toBe("/my/studio/new");
		await fixture.fillProjectIdFn("another-workshop");
		await act(async () => fixture.readFormFn().requestSubmit());
		await vi.waitFor(() =>
			expect(fixture.router.state.location.pathname).toBe("/my/studio/home"),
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

it("projects a published ID rejection onto the draft and allows correction without creating that project", async () => {
	const fixture = await mountStudioFn();
	try {
		fixture.control.beforeCreateFx = Effect.fail(
			new ProjectRepositoryError({
				operation: "create-project",
				reason: "published-id",
				message: "Published identity rejected.",
			}),
		);
		await fixture.fillProjectIdFn("published");
		await act(async () => fixture.readFormFn().requestSubmit());
		await vi.waitFor(() => expect(fixture.readInputFn().dataset.uiInvalid).toBe("true"));
		expect(fixture.readInputFn().value).toBe("published");
		expect(await Effect.runPromise(fixture.memory.listProjectsFx)).toEqual([]);
		fixture.control.beforeCreateFx = Effect.void;
		await fixture.fillProjectIdFn("my-new-draft");
		await act(async () => fixture.readFormFn().requestSubmit());
		await vi.waitFor(() =>
			expect(fixture.router.state.location.pathname).toBe("/my/studio/home"),
		);
		expect(await Effect.runPromise(fixture.memory.listProjectsFx)).toHaveLength(1);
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
			expect(fixture.router.state.location.pathname).toBe("/my/studio/home"),
		);
		expect(fixture.creates.mock.calls.map(([id]) => id)).toEqual([
			"departed-workshop",
			"successor-workshop",
		]);
	} finally {
		await fixture.closeFn();
	}
});
