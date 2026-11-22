import { join } from "node:path";
import { DiagnosticLogFiles } from "~/diagnostics/constant/DiagnosticLogFiles";
import type { StudioUserDataPaths } from "~studio/data/type/StudioUserDataPaths";

export const createStudioUserDataPathsFn = (root: string): StudioUserDataPaths => ({
	root,
	diagnostics: join(root, DiagnosticLogFiles.directory),
	catalog: join(root, "projects.json"),
	projects: join(root, "projects"),
	runtime: join(root, "runtime.json"),
});
