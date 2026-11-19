// @vitest-environment jsdom
import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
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
						source: "user",
						overridesBundled: false,
					},
				],
			}),
		),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.sync(refreshFn),
		removeFx,
		importFileFx: () => Effect.die("Unexpected import"),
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

it("closes project tools behind a pending Project loader", async () => {
	const f = await mountFn("projects");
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
