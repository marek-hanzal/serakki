import { Effect, SubscriptionRef } from "effect";
import { type ComponentProps } from "react";
import { vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import { renderGameDirectorySelector } from "../GameDirectorySelector.test/fixture";

const observed = vi.hoisted(() => {
	const dialogs: {
		create:
			| ComponentProps<
					typeof import("~/project-authoring/ui/ProjectCreateDialog").ProjectCreateDialog
			  >
			| undefined;
		deletion:
			| ComponentProps<
					typeof import("~/project-authoring/ui/ProjectDeleteDialog").ProjectDeleteDialog
			  >
			| undefined;
	} = {
		create: undefined,
		deletion: undefined,
	};
	return {
		...dialogs,
		createFx:
			vi.fn<
				(
					projectId: string,
				) => Effect.Effect<ProjectDescriptorSchema.Type, ProjectRepositoryError>
			>(),
	};
});
vi.mock("~/project-authoring/ui/ProjectCreateDialog", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~/project-authoring/ui/ProjectCreateDialog")>();
	return {
		ProjectCreateDialog: (props: ComponentProps<typeof original.ProjectCreateDialog>) => {
			observed.create = props;
			return <original.ProjectCreateDialog {...props} />;
		},
	};
});
vi.mock("~/project-authoring/ui/ProjectDeleteDialog", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~/project-authoring/ui/ProjectDeleteDialog")>();
	return {
		ProjectDeleteDialog: (props: ComponentProps<typeof original.ProjectDeleteDialog>) => {
			observed.deletion = props;
			return <original.ProjectDeleteDialog {...props} />;
		},
	};
});
vi.mock("~/project-authoring/fx/createFreshProjectFx", () => ({
	createFreshProjectFx: (projectId: string) => Effect.suspend(() => observed.createFx(projectId)),
}));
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
export const readCreateFn = () => {
	if (observed.create === undefined) throw new Error("Expected Create dialog.");
	return observed.create;
};
export const readDeleteFn = () => {
	if (observed.deletion === undefined) throw new Error("Expected Delete dialog.");
	return observed.deletion;
};
export const mountDialogsFn = async () => {
	observed.create = undefined;
	observed.deletion = undefined;
	observed.createFx.mockReset().mockImplementation((id) => Effect.succeed(descriptorFn(id)));
	const deleteFx = vi.fn((_projectId: string) => Effect.void);
	const catalog: GameDirectoryCatalog = {
		state: Effect.runSync(
			SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "ready",
				games: [],
			}),
		),
		awaitIdleFx: Effect.void,
		refreshFx: Effect.void,
		importFileFx: () => Effect.die("Unexpected import"),
		installFx: () => Effect.die("Unexpected install"),
		removeFx: () => Effect.die("Unexpected removal"),
	};
	const f = await renderGameDirectorySelector({
		catalog,
		projectRepository: {
			...UnavailableEditorProjectRepository,
			listProjectsFx: Effect.succeed(
				[
					"project-one",
					"project-two",
				].map((id) => ({
					type: "valid" as const,
					ownership: "managed" as const,
					project: descriptorFn(id),
				})),
			),
			deleteProjectFx: deleteFx,
		},
	});
	return {
		...f,
		deleteFx,
		createFx: observed.createFx,
	};
};
export const createOpenFn = (container: ParentNode) => {
	const button = container.querySelector<HTMLButtonElement>(
		'[data-ui="YourGamesProjectCreateOpen"]',
	);
	if (button === null) throw new Error("Create action missing.");
	button.click();
};
export const deleteOpenFn = (container: ParentNode, index = 0) => {
	const button = container.querySelectorAll<HTMLButtonElement>(
		'[data-ui="YourGamesProjectDelete"]',
	)[index];
	if (button === undefined) throw new Error("Delete action missing.");
	button.click();
};
