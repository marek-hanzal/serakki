import { Context } from "effect";
import type { ProjectWriteAdmissionService } from "~studio/project-authoring/type/ProjectWriteAdmissionService";

/** Serializes admitted writes and drains them before replacement; also owns replacement/rename navigation exclusion. */
export class ProjectWriteAdmission extends Context.Service<
	ProjectWriteAdmission,
	ProjectWriteAdmissionService
>()("ProjectWriteAdmission") {
	//
}
