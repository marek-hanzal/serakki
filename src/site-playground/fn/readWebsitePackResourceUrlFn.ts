import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

/** Packs share immutable bodies only inside their project's delivery prefix. */
export const readWebsitePackResourceUrlFn = (
	packUrl: string,
	resource: Pick<ProjectResourceSchema.Type, "uid" | "type" | "version">,
) => {
	const project = packUrl.replace(/\/pack\.json(?:[?#].*)?$/, "/");
	const extension = readResourceExtensionFn(resource.type, resource.uid);
	return `${project}assets/${resource.version}.${extension}`;
};
