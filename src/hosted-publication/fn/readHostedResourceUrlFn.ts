import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";

/** HTTP delivery resolves the same flat UID filename beside the admitted pack. */
export const readHostedResourceUrlFn = (
	packUrl: string,
	resource: Pick<ProjectResourceSchema.Type, "type" | "uid">,
) =>
	`${packUrl.replace(/pack\.json(?:[?#].*)?$/, "")}${encodeURIComponent(readGameResourcePathFn(resource))}`;
