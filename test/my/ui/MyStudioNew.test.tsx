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

async function returnFromPendingHubFn(fixture: Awaited<ReturnType<typeof mountStudioFn>>) {
	const departing = Promise.withResolvers<void>();
	const visit = fixture.router.state.location;
	const form = fixture.readFormFn();
	const count = fixture.creates.mock.calls.length;
	const hub = fixture.router.routesById["/my/hub"];
	const pendingMs = fixture.router.options.defaultPendingMs;
	expect(typeof visit.state.__TSR_key).toBe("string");
	hub.options.loader = () => departing.promise;
	fixture.router.update({
		defaultPendingMs: 1_000,
	});
	try {
		await act(async () => {
			void fixture.router.navigate({
				to: "/my/hub",
			});
		});
		expect(fixture.router.state.status).toBe("pending");
		expect(fixture.router.state.location.pathname).toBe("/my/hub");
		await act(async () => form.requestSubmit());
		expect(fixture.creates).toHaveBeenCalledTimes(count);
		await act(async () => fixture.router.history.back());
		await vi.waitFor(() => expect(fixture.router.state.status).toBe("idle"));
		expect(fixture.router.state.location).not.toBe(visit);
		expect(fixture.router.state.location.state.__TSR_key).toBe(visit.state.__TSR_key);
		expect(fixture.readFormFn()).toBe(form);
	} finally {
		departing.resolve();
		hub.options.loader = undefined;
		fixture.router.update({
			defaultPendingMs: pendingMs,
		});
	}
}

it("creates once, retries canceled Studio opening and retries only listing after accepted creation", async () => {
	const fixture = await mountStudioFn("/my/studio/home");
	const blockedFn = vi.fn();
	const stopFn = fixture.router.history.block({
		enableBeforeUnload: false,
		blockerFn: ({ nextLocation }) => {
			if (nextLocation.pathname !== "/my/studio/new-workshop") return false;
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
		await fixture.fillProjectIdFn("draft-workshop");
		await returnFromPendingHubFn(fixture);
		expect(fixture.readInputFn().value).toBe("draft-workshop");
		await fixture.fillProjectIdFn("new-workshop");
		expect(fixture.readInputFn().value).toBe("new-workshop");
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
		await returnFromPendingHubFn(fixture);
		expect(fixture.readInputFn().value).toBe("new-workshop");
		stopFn();
		await act(async () => {
			retry.click();
			retry.click();
		});
		await vi.waitFor(() => {
			expect(fixture.router.state.status).toBe("idle");
			expect(fixture.router.state.location.pathname).toBe("/my/studio/new-workshop");
		});
		await act(async () => {
			await fixture.router.navigate({
				to: "/my/studio/home",
			});
		});
		expect(fixture.container.querySelector('[data-ui="StudioProjectOpen"]')).toBeNull();
		fixture.control.listFails = false;
		// Router settlement can precede React's low-priority projection of control admission.
		const refresh = await vi.waitFor(() => {
			const button = fixture.container.querySelector('[data-action="refresh projects"]');
			if (!(button instanceof HTMLButtonElement)) throw new Error("Refresh missing.");
			expect(button.disabled).toBe(false);
			return button;
		});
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
			expect(fixture.router.state.location.pathname).toBe("/my/studio/another-workshop"),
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
			expect(fixture.router.state.location.pathname).toBe("/my/studio/successor-workshop"),
		);
		expect(fixture.creates.mock.calls.map(([id]) => id)).toEqual([
			"departed-workshop",
			"successor-workshop",
		]);
	} finally {
		await fixture.closeFn();
	}
});
