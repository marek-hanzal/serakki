import { match } from "ts-pattern";
import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";

/** Maps one Project form issue path to the routed section that owns it. */
export const readProjectSectionForPathFn = (path: ReadonlyArray<PropertyKey>): ProjectSectionId => {
	return match(path[0])
		.returnType<ProjectSectionId>()
		.with("introduction", () => "introduction")
		.with("hero", () => "images")
		.with("start", () => (path[1] === "timeOfDayMs" ? "general" : "board"))
		.with("spaces", () => "board")
		.otherwise(() => "general");
};
