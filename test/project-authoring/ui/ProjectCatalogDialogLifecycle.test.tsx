// @vitest-environment jsdom

import { Effect, SubscriptionRef } from "effect";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import {
	buttonByText,
	cleanupGameDirectorySelectorTests,
	renderGameDirectorySelector,
} from "~test/game-selector/ui/GameDirectorySelector.test/fixture";

const creation = vi.hoisted(() => ({
	runFx: vi.fn<
		(projectId: string) => Effect.Effect<ProjectDescriptorSchema.Type, ProjectRepositoryError>
	>(),
}));

vi.mock("~/project-authoring/fx/createFreshProjectFx", async () => {
	const { Effect } = await import("effect");
	return {
		createFreshProjectFx: (projectId: string) =>
			Effect.suspend(() => creation.runFx(projectId)),
	};
});

const descriptorFn = (projectId: string): ProjectDescriptorSchema.Type => ({
	projectId,
	title: projectId,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
});

const readyCatalogFn = (): GameDirectoryCatalog => ({
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "ready",
			games: [],
		}),
	),
	awaitIdleFx: Effect.void,
	refreshFx: Effect.void,
	importFileFx: () => Effect.die("Unexpected Game import."),
	installFx: () => Effect.die("Unexpected Game installation."),
	removeFx: () => Effect.die("Unexpected Game removal."),
});

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	creation.runFx.mockReset();
	vi.restoreAllMocks();
});

describe("project catalog dialog request identity", () => {
	it("does not admit a retained project refresh after Back claims the same event turn", async () => {
		const loadProjectsFn = vi.fn(() => []);
		const { container, router } = await renderGameDirectorySelector({
			catalog: readyCatalogFn(),
			loadProjectsFn,
		});
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
		);
		const refresh = buttonByText(container, "Refresh");
		const back = buttonByText(container, "Back");
		const readsBeforeLeaving = loadProjectsFn.mock.calls.length;
		await act(async () => {
			back.click();
			refresh.click();
		});
		expect(router.state.location.pathname).toBe("/desktop/main-menu");
		expect(loadProjectsFn).toHaveBeenCalledTimes(readsBeforeLeaving);
	});

	it("closes a committed create after failed reload without closing or reviving another dialog", async () => {
		let created = false;
		creation.runFx.mockImplementationOnce((projectId) =>
			Effect.sync(() => {
				created = true;
				return descriptorFn(projectId);
			}),
		);
		creation.runFx.mockReturnValueOnce(
			Effect.fail(
				new ProjectRepositoryError({
					operation: "create-project",
					message: "Second creation rejected",
				}),
			),
		);
		const { container, router } = await renderGameDirectorySelector({
			catalog: readyCatalogFn(),
			projectRepository: {
				...UnavailableEditorProjectRepository,
				listProjectsFx: Effect.suspend(() =>
					created
						? Effect.fail(
								new ProjectRepositoryError({
									operation: "list-projects",
									message: "Reload rejected",
								}),
							)
						: Effect.succeed([]),
				),
			},
		});
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
		);
		const openFn = () => {
			const button = container.querySelector<HTMLButtonElement>(
				'[data-ui="YourGamesProjectCreateOpen"]',
			);
			if (button === null) throw new Error("Create action missing.");
			button.click();
		};
		await act(async () => openFn());
		await act(async () => buttonByText(container, "Create project").click());
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="EditorProjectCreateDialog"]')).toBeNull(),
		);
		expect(creation.runFx).toHaveBeenCalledOnce();
		expect(container.textContent).toContain("Recent projects could not be refreshed.");
		expect(router.state.location.pathname).toBe("/desktop/games");

		await act(async () => openFn());
		expect(container.querySelector('[data-ui="EditorProjectCreateDialog"]')).not.toBeNull();
		await act(async () => buttonByText(container, "Create project").click());
		await vi.waitFor(() => expect(container.textContent).toContain("Second creation rejected"));
		expect(container.querySelector('[data-ui="EditorProjectCreateDialog"]')).not.toBeNull();
		expect(creation.runFx).toHaveBeenCalledTimes(2);
		await act(async () => buttonByText(container, "Cancel").click());
		expect(container.querySelector('[data-ui="EditorProjectCreateDialog"]')).toBeNull();
		await act(async () => buttonByText(container, "Refresh").click());
		expect(container.querySelector('[data-ui="EditorProjectCreateDialog"]')).toBeNull();
		expect(creation.runFx).toHaveBeenCalledTimes(2);
	});

	it("consumes an exact delete receipt without dismissing a newly selected project", async () => {
		let projects: ReadonlyArray<ProjectCandidateSchema.Type> = [
			{
				type: "valid",
				ownership: "managed",
				project: descriptorFn("project-one"),
			},
			{
				type: "valid",
				ownership: "managed",
				project: descriptorFn("project-two"),
			},
		];
		const deleteProjectFx = vi.fn((projectId: string) =>
			Effect.sync(() => {
				projects = projects.filter(
					(candidate) =>
						candidate.type !== "valid" || candidate.project.projectId !== projectId,
				);
			}),
		);
		const { container } = await renderGameDirectorySelector({
			catalog: readyCatalogFn(),
			projectRepository: {
				...UnavailableEditorProjectRepository,
				listProjectsFx: Effect.sync(() => projects),
				deleteProjectFx,
			},
		});
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="YourGamesPanelSwitch"]')?.click(),
		);
		const openFn = () => {
			const button = container.querySelector<HTMLButtonElement>(
				'[data-ui="YourGamesProjectDelete"]',
			);
			if (button === null) throw new Error("Delete action missing.");
			button.click();
		};
		await act(async () => openFn());
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('[data-ui="EditorProjectDeleteConfirm"]')
				?.click(),
		);
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="EditorProjectDeleteDialog"]')).toBeNull(),
		);
		expect(deleteProjectFx).toHaveBeenCalledExactlyOnceWith("project-one");
		await act(async () => openFn());
		const dialog = container.querySelector('[data-ui="EditorProjectDeleteDialog"]');
		expect(dialog?.textContent).toContain("project-two");
		await act(async () => buttonByText(container, "Cancel").click());
		await act(async () => buttonByText(container, "Refresh").click());
		expect(container.querySelector('[data-ui="EditorProjectDeleteDialog"]')).toBeNull();
		expect(deleteProjectFx).toHaveBeenCalledOnce();
	});
});
