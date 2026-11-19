import type { ComponentProps } from "react";
import { vi } from "vitest";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { renderProjectCatalog } from "../ProjectCatalog.test/fixture";

const observed = vi.hoisted(
	(): {
		list:
			| ComponentProps<
					typeof import("~studio/project-authoring/ui/YourProjectsList").YourProjectsList
			  >
			| undefined;
	} => ({
		list: undefined,
	}),
);
vi.mock("~studio/project-authoring/ui/YourProjectsList", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~studio/project-authoring/ui/YourProjectsList")>();
	return {
		...original,
		YourProjectsList: (props: ComponentProps<typeof original.YourProjectsList>) => {
			observed.list = props;
			return <original.YourProjectsList {...props} />;
		},
	};
});
export const readListFn = () => {
	if (observed.list === undefined) throw new Error("Expected catalog list.");
	return observed.list;
};
export const keyFn = (key: string) =>
	document.body.dispatchEvent(
		new KeyboardEvent("keydown", {
			key,
			bubbles: true,
		}),
	);
export const blockedProject = {
	type: "invalid",
	root: "/projects/blocked",
	title: "Blocked source",
	validationError: "Broken project",
} satisfies ProjectCandidateSchema.Type;
export const mountCollectionsFn = async () => {
	observed.list = undefined;
	let projects: ReadonlyArray<ProjectCandidateSchema.Type> = [
		blockedProject,
	];
	const loadProjectsFn = vi.fn(() => projects);
	const f = await renderProjectCatalog({
		loadProjectsFn,
	});
	const importFn = vi.fn(async () => ({
		type: "success" as const,
		value: null,
	}));
	const openFn = vi.fn(async (_root: string) => ({
		type: "success" as const,
		value: undefined,
	}));
	const dismissFn = vi.fn(async (root: string) => {
		projects = projects.filter((p) => p.type !== "invalid" || p.root !== root);
		return {
			type: "success" as const,
			value: undefined,
		};
	});
	Object.defineProperty(readTestRendererApiFn(), "studio", {
		configurable: true,
		value: {
			importJsonDirectoryFn: importFn,
			openProjectDirectoryFn: openFn,
			dismissInvalidProjectFn: dismissFn,
		},
	});
	return {
		...f,
		loadProjectsFn,
		importFn,
		openFn,
		dismissFn,
		replaceProjectsFn: (next: ReadonlyArray<ProjectCandidateSchema.Type>) => {
			projects = next;
		},
	};
};
