import { type StudioCliImportSchema } from "~studio/resource-authoring/schema/StudioCliImportSchema";
import { type StudioCliImportResultSchema } from "~studio/resource-authoring/schema/StudioCliImportResultSchema";
import type { Result } from "effect";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { StudioCliReplaceArtworkSchema } from "~studio/resource-authoring/schema/StudioCliReplaceArtworkSchema";
import type { StudioCliReplaceArtworkResultSchema } from "~studio/resource-authoring/schema/StudioCliReplaceArtworkResultSchema";
import type { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import type { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";
export interface LocalServerAdmission {
	readonly token: string;
	readonly boardCommandsFn?: (
		input: BoardCommandSchema.Type,
		signal: AbortSignal,
	) => Promise<BoardCommandBatchResultSchema.Type>;
	readonly importFn:
		| ((input: StudioCliImportSchema.Type) => Promise<StudioCliImportResultSchema.Type>)
		| undefined;
	readonly replaceArtworkFn?: (
		input: StudioCliReplaceArtworkSchema.Type,
	) => Promise<Result.Result<StudioCliReplaceArtworkResultSchema.Type, ProjectRepositoryError>>;
}
