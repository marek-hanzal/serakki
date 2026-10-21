import { useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { readItemTemplateReferencesFn } from "~/game-config-validation/fn/readItemTemplateReferencesFn";
import { useTemplateCommands } from "~/template-authoring/ui/useTemplateCommands";

export namespace useTemplatesController {
	export interface Output {
		readonly projectId: string;
		readonly query: string;
		readonly filter: "all" | "unused";
		readonly templates: readonly TemplateSchema.Type[];
		readonly templateCount: number;
		readonly copyPendingUid: string | undefined;
		readonly copyError: string | undefined;
		readonly copyFn: (templateUid: string) => Promise<void>;
		readonly changeQueryFn: (query: string) => void;
		readonly changeFilterFn: (filter: "all" | "unused") => void;
	}
}

/** Keeps catalog view intent while projecting each canonical publication; commands retain settlement. */
export const useTemplatesController = (): useTemplatesController.Output => {
	const project = useStudioProject();
	const {
		pendingUid: copyPendingUid,
		error: copyError,
		copyFn,
	} = useTemplateCommands({
		project,
	});
	const [query, setQueryFn] = useState("");
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const allTemplates = project.config.templates ?? [];
	const usedTemplateUids = new Set(project.config.start.spaces.map((entry) => entry.templateUid));
	for (const item of project.config.itemById.values())
		for (const reference of readItemTemplateReferencesFn(item))
			usedTemplateUids.add(reference.templateUid);
	const templates = allTemplates
		.filter(
			(template) =>
				(filter === "all" || !usedTemplateUids.has(template.uid)) &&
				`${template.title} ${template.uid}`
					.toLocaleLowerCase()
					.includes(query.toLocaleLowerCase()),
		)
		.sort(
			(a, b) =>
				a.title.localeCompare(b.title, undefined, {
					sensitivity: "base",
				}) || a.uid.localeCompare(b.uid),
		);
	return {
		projectId: project.projectId,
		query,
		filter,
		templates,
		templateCount: allTemplates.length,
		copyPendingUid,
		copyError,
		copyFn,
		changeQueryFn: setQueryFn,
		changeFilterFn: setFilterFn,
	};
};
