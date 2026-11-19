import { join } from "node:path";
import { DiagnosticLogFiles } from "~/application-diagnostics/constant/DiagnosticLogFiles";
import type { StudioUserDataPaths } from "~studio/application-data/type/StudioUserDataPaths";

export const createStudioUserDataPathsFn = (root: string): StudioUserDataPaths => ({
	root,
	diagnostics: join(root, DiagnosticLogFiles.directory),
	preferences: join(root, "preferences"),
	incidents: join(root, "incidents"),
	catalog: join(root, "projects.json"),
	projects: join(root, "projects"),
	runtime: join(root, "runtime.json"),
});
