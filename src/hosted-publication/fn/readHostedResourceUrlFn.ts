import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

/** Packs share immutable bodies only inside their project's delivery prefix. */
export const readHostedResourceUrlFn = (
	packUrl: string,
	resource: Pick<ProjectResourceSchema.Type, "type" | "version">,
) => {
	const project = packUrl.replace(/\/pack\.json(?:[?#].*)?$/, "/");
	const extension = resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif";
	return `${project}assets/${resource.version}.${extension}`;
};
