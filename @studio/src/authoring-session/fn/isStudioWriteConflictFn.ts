import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Identifies the repository freshness rejection that can be recovered by explicit confirmation. */
export const isStudioWriteConflictFn = (error: unknown): error is ProjectRepositoryError =>
	error instanceof ProjectRepositoryError && error.reason === "revision-conflict";
