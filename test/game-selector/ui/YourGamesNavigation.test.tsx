// @vitest-environment jsdom
import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import {
	buttonByText,
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "./GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});
const controlFn = <Element extends HTMLElement>(host: ParentNode, selector: string) => {
	const element = host.querySelector<Element>(selector);
	if (!element) throw new Error("Missing control: " + selector);
	return element;
};
const mountFn = async (initialCollection?: "games" | "projects") => {
	const gate = Promise.withResolvers<void>();
	const beforeOpenFn = vi.fn(() => gate.promise);
	const removeFx = vi.fn((_id: string) => Effect.void);
	const refreshFn = vi.fn();
	const pickerFn = vi.fn(() => Promise.resolve(null));
	const project = {
		type: "valid",
		ownership: "managed",
		project: {
			projectId: "project",
			title: "Project",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	} satisfies ProjectCandidateSchema.Type;
	const loadProjectsFn = vi.fn(() => [
		project,
	]);
	const catalog: GameDirectoryCatalog = {
		state: Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "ready",
				games: [
					{
						packageId: "game",
						contentHash: "a".repeat(64),
						title: "Game",
						version: "1.0",
						serakki: "1",
						projectRevision: 1,
						source: "user",
						overridesBundled: false,
						filename: "game.directory",
					},
				],
			}),
		),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.sync(refreshFn),
		removeFx,
		importFileFx: () => Effect.die("Unexpected import"),
		installFx: () => Effect.die("Unexpected install"),
	};
	const f = await renderGameDirectorySelector({
		initialCollection,
		catalog,
		beforeOpenFn,
		loadProjectsFn,
		selectImportFileFn: pickerFn,
	});
	const importFn = vi.fn(async () => ({
		type: "success" as const,
		value: null,
	}));
	Object.defineProperty(readTestRendererApiFn(), "studio", {
		configurable: true,
		value: {
			importJsonDirectoryFn: importFn,
		},
	});
	return {
		...f,
		gate,
		beforeOpenFn,
		removeFx,
		refreshFn,
		pickerFn,
		loadProjectsFn,
		importFn,
	};
};

it("blocks catalog commands and Back in the same tick as opening a Game and while its loader waits", async () => {
	const f = await mountFn();
	const remove = controlFn<HTMLButtonElement>(f.container, '[data-action="remove game game"]');
	const picker = controlFn<HTMLButtonElement>(f.container, '[data-action="import game"]');
	const refresh = controlFn<HTMLButtonElement>(f.container, '[data-action="refresh games"]');
	try {
		await act(async () => {
			controlFn<HTMLAnchorElement>(f.container, '[data-action="open game game"]').click();
			remove.click();
		});
		await vi.waitFor(() => expect(f.beforeOpenFn).toHaveBeenCalledOnce());
		await act(async () => {
			picker.click();
			refresh.click();
			buttonByText(f.container, "Back").click();
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "e",
					bubbles: true,
				}),
			);
		});
		expect(f.removeFx).not.toHaveBeenCalled();
		expect(f.pickerFn).not.toHaveBeenCalled();
		expect(f.refreshFn).not.toHaveBeenCalled();
		expect(remove.disabled).toBe(true);
		expect(picker.disabled).toBe(true);
		expect(refresh.disabled).toBe(true);
		expect(f.router.state.location.pathname).toBe("/desktop/enter-game/game");
		expect(f.container.querySelector('[data-action="refresh games"]')).not.toBeNull();
	} finally {
		await act(async () => {
			f.gate.resolve();
		});
	}
	await vi.waitFor(() =>
		expect(f.router.state.resolvedLocation?.pathname).toBe("/desktop/enter-game/game"),
	);
});

it("closes project tools and panel selection behind a pending Project loader", async () => {
	const f = await mountFn("projects");
	expect(
		f.container
			.querySelector('[data-ui="YourGamesPanelSelected"]')
			?.getAttribute("data-ui-collection"),
	).toBe("projects");
	const reads = f.loadProjectsFn.mock.calls.length;
	const refresh = controlFn<HTMLButtonElement>(f.container, '[data-action="refresh projects"]');
	const create = controlFn<HTMLButtonElement>(f.container, '[data-action="create project"]');
	const picker = controlFn<HTMLButtonElement>(f.container, '[data-action="open project folder"]');
	const deletion = controlFn<HTMLButtonElement>(
		f.container,
		'[data-action="delete project project"]',
	);
	try {
		await act(async () => {
			controlFn<HTMLAnchorElement>(
				f.container,
				'[data-action="open project project"]',
			).click();
			refresh.click();
		});
		await vi.waitFor(() => expect(f.beforeOpenFn).toHaveBeenCalledOnce());
		await act(async () => {
			create.click();
			picker.click();
			deletion.click();
			controlFn<HTMLButtonElement>(f.container, '[data-action="show my games"]').click();
			buttonByText(f.container, "Back").click();
		});
		expect(f.loadProjectsFn).toHaveBeenCalledTimes(reads);
		expect(f.importFn).not.toHaveBeenCalled();
		expect(f.container.querySelector('[data-ui="StudioProjectCreateDialog"]')).toBeNull();
		expect(f.container.querySelector('[data-ui="StudioProjectDeleteDialog"]')).toBeNull();
		for (const button of [
			refresh,
			create,
			picker,
			deletion,
		])
			expect(button.disabled).toBe(true);
		expect(f.router.state.location.pathname).toBe("/desktop/studio/project");
		expect(f.container.querySelector('[data-action="refresh projects"]')).not.toBeNull();
	} finally {
		await act(async () => {
			f.gate.resolve();
		});
	}
	await vi.waitFor(() =>
		expect(f.router.state.resolvedLocation?.pathname).toBe("/desktop/studio/project"),
	);
});

it("reopens the same selector after cancelled native navigation without admitting a queued command", async () => {
	const f = await mountFn();
	try {
		await act(async () =>
			controlFn<HTMLAnchorElement>(f.container, '[data-action="open game game"]').click(),
		);
		await vi.waitFor(() => expect(f.beforeOpenFn).toHaveBeenCalledOnce());
		await act(async () =>
			controlFn<HTMLButtonElement>(f.container, '[data-action="import game"]').click(),
		);
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/games",
				replace: true,
			});
		});
		expect(f.pickerFn).not.toHaveBeenCalled();
		const picker = controlFn<HTMLButtonElement>(f.container, '[data-action="import game"]');
		expect(picker.disabled).toBe(false);
		await act(async () => picker.click());
		await vi.waitFor(() => expect(f.pickerFn).toHaveBeenCalledOnce());
	} finally {
		await act(async () => {
			f.gate.resolve();
		});
	}
	expect(f.router.state.location.pathname).toBe("/desktop/games");
});
