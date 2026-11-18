import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

/** A pack hash namespaces the CLI's flat portable media files. */
export const readWebsitePackResourceUrlFn = (
	packUrl: string,
	resource: Pick<ProjectResourceSchema.Type, "uid" | "type">,
) => {
	const project = packUrl.replace(/\/pack\.json(?:[?#].*)?$/, "/");
	return `${project}${readGameResourcePathFn(resource)}`;
};
