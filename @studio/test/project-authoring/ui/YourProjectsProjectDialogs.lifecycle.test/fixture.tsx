import { Effect } from "effect";
import { type ComponentProps } from "react";
import { vi } from "vitest";
import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { UnavailableStudioProjectRepository } from "~test/support/layer/TestRendererLayer";
import { renderProjectCatalog } from "../ProjectCatalog.test/fixture";

const observed = vi.hoisted(() => {
	const dialogs: {
		create:
			| ComponentProps<
					typeof import("~studio/project-authoring/ui/ProjectIdDialogForm").ProjectIdDialogForm
			  >
			| undefined;
		deletion:
			| ComponentProps<
					typeof import("~studio/project-authoring/ui/ProjectDeleteDialog").ProjectDeleteDialog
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
vi.mock("~studio/project-authoring/ui/ProjectIdDialogForm", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~studio/project-authoring/ui/ProjectIdDialogForm")>();
	return {
		ProjectIdDialogForm: (props: ComponentProps<typeof original.ProjectIdDialogForm>) => {
			if (props.mode === "create") observed.create = props;
			return <original.ProjectIdDialogForm {...props} />;
		},
	};
});
vi.mock("~studio/project-authoring/ui/ProjectDeleteDialog", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~studio/project-authoring/ui/ProjectDeleteDialog")>();
	return {
		ProjectDeleteDialog: (props: ComponentProps<typeof original.ProjectDeleteDialog>) => {
			observed.deletion = props;
			return <original.ProjectDeleteDialog {...props} />;
		},
	};
});
vi.mock("~studio/project-authoring/fx/createFreshProjectFx", () => ({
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
	const f = await renderProjectCatalog({
		projectRepository: {
			...UnavailableStudioProjectRepository,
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
	const button = container.querySelector<HTMLButtonElement>('[data-action="create project"]');
	if (button === null) throw new Error("Create action missing.");
	button.click();
};
export const deleteOpenFn = (container: ParentNode, index = 0) => {
	const button = container.querySelectorAll<HTMLButtonElement>(
		'[data-ui="YourProjectsProjectDelete"]',
	)[index];
	if (button === undefined) throw new Error("Delete action missing.");
	button.click();
};
