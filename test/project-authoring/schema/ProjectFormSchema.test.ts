import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";

import { createProjectFormSchema } from "~/project-authoring/schema/createProjectFormSchema";
import type { ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

const createProject = (
	overrides?: Partial<ProjectPayloadSchema.Type>,
): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 0,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
	...overrides,
});

const createValidFormValue = (project: ProjectPayloadSchema.Type): ProjectFormSchema.Type => ({
	title: project.config.meta.title,
	runtime: project.config.meta.runtime,
	icon: project.config.resources.icon ?? "",
	introduction: project.config.meta.introduction ?? "",
	hero: project.config.resources.hero,
	avatars: {
		"avatar-01": "",
		"avatar-02": "",
		"avatar-03": "",
		"avatar-04": "",
		"avatar-05": "",
		"avatar-06": "",
		"avatar-07": "",
		"avatar-08": "",
	},
	board: project.config.meta.board,
	templates: project.config.templates ?? [],
	start: project.config.start,
});

it("validates a title-only draft against fresh source without reviving an unchanged deleted template", () => {
	const project = createProject();
	const baseline = createValidFormValue(project);
	const draft = {
		...baseline,
		title: "Local title",
	};
	const fresh = {
		...project,
		config: prepareGameConfigFn({
			...editorTestPayload.config,
			templates: [],
			start: {
				currentSpace: 0,
				spaces: [],
			},
		}),
	};
	expect(createProjectFormSchema(fresh, baseline).safeParse(draft).success).toBe(true);
	const changed = {
		...draft,
		templates: baseline.templates.map((template) => ({
			...template,
			title: "Local template",
		})),
	};
	expect(createProjectFormSchema(fresh, baseline).safeParse(changed).success).toBe(false);
});
