// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import {
	buttonByText,
	cleanupProjectCatalogTests,
	renderProjectCatalog,
} from "./ProjectCatalog.test/fixture";

afterEach(async () => {
	await cleanupProjectCatalogTests();
	vi.restoreAllMocks();
});
const controlFn = <Element extends HTMLElement>(host: ParentNode, selector: string) => {
	const element = host.querySelector<Element>(selector);
	if (!element) throw new Error("Missing control: " + selector);
	return element;
};
const mountFn = async () => {
	const gate = Promise.withResolvers<void>();
	const beforeOpenFn = vi.fn(() => gate.promise);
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
	const f = await renderProjectCatalog({
		beforeOpenFn,
		loadProjectsFn,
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
		loadProjectsFn,
		importFn,
	};
};

it("closes project tools behind a pending Project loader", async () => {
	const f = await mountFn();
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
