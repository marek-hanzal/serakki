// @vitest-environment jsdom
// long-file: 278 lines; the four Shell lifecycle scenarios share one module-mock set and the routed harness in StudioShell.test/fixture.ts.
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { createSimpleItem } from "~test/game-config-validation/support/gameValidationTestSource";
import { Effect, Exit } from "effect";
import { act, createElement } from "react";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { refreshStudioProjectFx } from "~studio/authoring-session/fx/refreshStudioProjectFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import {
	createTestRouter,
	gate,
	readActiveWorkspace,
	renderRouter,
	unmountRoutersFn,
} from "./StudioShell.test/fixture";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		projectId: "studio-test",
		title: "Studio test",
	}),
}));

vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: new Map(
			Object.entries({
				101: {
					...createSimpleItem({
						uid: 101,
						title: "item:beta",
					}),
					uid: 101,
				},
			}),
		),
		options: [
			{
				id: 101,
				label: "Beta item",
				meta: "Resource · item:beta",
				terms: [
					101,
					"Beta item",
					"Resource",
				],
			},
		],
	}),
}));

vi.mock("~studio/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () =>
		createElement("span", {
			"data-ui": "ItemThumbnailProbe",
		}),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

beforeEach(() => {
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {
			lifecycle: {},
		},
	});
});

afterEach(async () => {
	await unmountRoutersFn();
	document.body.replaceChildren();
});

describe("StudioShell", () => {
	it("retires submenu hover while an outside loader retains the departing Studio", async () => {
		const departure = gate();
		const router = createTestRouter({
			outsideLoaderFn: () => departure.promise,
		});
		const { container } = await renderRouter(router);
		const groupSelector = '[data-ui="StudioWorkspaceGroup"][data-workspace-group="game"]';
		const group = container.querySelector<HTMLButtonElement>(groupSelector);
		if (group === null) throw new Error("Missing Game workspace group.");
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				group.dispatchEvent(
					new MouseEvent("mouseenter", {
						bubbles: true,
					}),
				);
				pending = router.navigate({
					href: "/outside",
				});
				await Promise.resolve();
			});
			expect(router.state.status).toBe("pending");
			const retainedGroup = container.querySelector<HTMLButtonElement>(groupSelector);
			if (retainedGroup === null) throw new Error("Departing Studio was not retained.");
			expect(retainedGroup.disabled).toBe(true);
			await act(async () => {
				retainedGroup.dispatchEvent(
					new MouseEvent("mouseenter", {
						bubbles: true,
					}),
				);
				retainedGroup.click();
				await new Promise((resolveFn) => setTimeout(resolveFn, 120));
			});
			expect(document.querySelector('[data-ui="StudioWorkspaceMenu"]')).toBeNull();
			expect(router.state.location.pathname).toBe("/outside");
		} finally {
			await act(async () => {
				departure.resolve();
				await pending;
			});
		}
	});

	it("uses the same guarded shell exit when an outer Back has no earlier history", async () => {
		const router = createTestRouter({});
		const { container } = await renderRouter(router);
		const writes = gate();
		const awaitIdleFn = vi.fn(async () => {
			await writes.promise;
			return {
				type: "success" as const,
				value: undefined,
			};
		});
		Object.defineProperty(readTestRendererApiFn(), "studio", {
			configurable: true,
			value: {
				awaitIdleFn,
			},
		});
		const back = container.querySelector<HTMLAnchorElement>('[data-ui="OuterBackProbe"]');
		const close = container.querySelector<HTMLButtonElement>('[data-ui="StudioExit"]');
		if (back === null || close === null) throw new Error("Missing Studio navigation controls.");
		try {
			await act(async () => back.click());
			await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
			expect(router.state.location.pathname).toBe("/studio/studio-test/build");
			expect(close.disabled).toBe(true);
			await act(async () => writes.resolve());
			await vi.waitFor(() => expect(router.state.location.pathname).toBe("/projects"));
		} finally {
			writes.resolve();
		}
	});

	it("keeps Close usable after refresh rejects while exit is waiting for writes", async () => {
		const router = createTestRouter({});
		const { container } = await renderRouter(router);
		const exitIdle = gate();
		const replacement = gate();
		const replacementStarted = gate();
		const awaitIdleFn = vi.fn(async () => ({
			type: "success" as const,
			value: undefined,
		}));
		awaitIdleFn.mockImplementationOnce(async () => {
			await exitIdle.promise;
			return {
				type: "success" as const,
				value: undefined,
			};
		});
		Object.defineProperty(readTestRendererApiFn(), "studio", {
			configurable: true,
			value: {
				awaitIdleFn,
			},
		});
		const close = container.querySelector<HTMLButtonElement>('[data-ui="StudioExit"]')!;
		await act(async () => close.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		expect(close.disabled).toBe(true);
		const replacementFx = refreshStudioProjectFx({
			isNavigationPendingFn: () => router.state.status === "pending",
			projectId: "studio-test",
		}).pipe(
			Effect.provideService(
				ApplicationDiagnostics,
				Effect.runSync(
					createTestApplicationDiagnosticsFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.diagnostics,
					),
				),
			),
		);
		const repository = RendererRuntime.runSync(ProjectRepository);
		const pending = RendererRuntime.runPromiseExit(
			replacementFx.pipe(
				Effect.provideService(ProjectRepository, {
					...repository,
					awaitProjectIdleFx: () =>
						Effect.sync(() => replacementStarted.resolve()).pipe(
							Effect.andThen(Effect.promise(() => replacement.promise)),
							Effect.andThen(
								Effect.fail(
									new ProjectRepositoryError({
										operation: "await-idle",
										message: "Pending replacement failed.",
									}),
								),
							),
						),
				}),
			),
		);
		try {
			await replacementStarted.promise;
			await act(async () => {
				exitIdle.resolve();
				await exitIdle.promise;
			});
			await act(async () => {
				replacement.resolve();
				expect(Exit.isFailure(await pending)).toBe(true);
			});
			expect(router.state.location.pathname).toBe("/studio/studio-test/build");
			expect(close.disabled).toBe(false);
			await act(async () => close.click());
			await vi.waitFor(() => expect(router.state.location.pathname).toBe("/main-menu"));
		} finally {
			exitIdle.resolve();
			replacement.resolve();
			await pending;
		}
	});

	it("keeps a dirty draft mounted when workspace navigation is canceled", async () => {
		const router = createTestRouter({
			dirty: true,
		});
		const { container, owner } = await renderRouter(router);
		const acceptedWorkspace = readActiveWorkspace(container);
		const projectGroup = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioWorkspaceGroup"][data-workspace-group="project"]',
		);
		if (projectGroup === null) throw new Error("Missing Project workspace group.");
		await act(async () => projectGroup.click());
		const projectLink = document.querySelector<HTMLAnchorElement>(
			'[data-ui="StudioWorkspaceMenu"] [data-workspace-id="project"]',
		);
		if (projectLink === null) throw new Error("Missing Project workspace link.");
		await act(async () => {
			projectLink.click();
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		expect(readActiveWorkspace(container)).toBe(acceptedWorkspace);
		expect(projectGroup.getAttribute("data-ui-transitioning")).toBe("false");
		await act(async () => owner.decideFn("cancel"));

		expect(router.state.location.pathname).toBe("/studio/studio-test/items/903/form/identity");
		expect(container.querySelector('[data-ui="DirtyDraftProbe"]')).not.toBeNull();
		expect(projectGroup.getAttribute("data-ui-transitioning")).toBe("false");
	});
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
