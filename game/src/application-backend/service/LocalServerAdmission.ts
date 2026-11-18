import { type StudioCliImportSchema } from "~/resource-authoring/schema/StudioCliImportSchema";
import { type StudioCliImportResultSchema } from "~/resource-authoring/schema/StudioCliImportResultSchema";
import type { Result } from "effect";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { StudioCliReplaceArtworkSchema } from "~/resource-authoring/schema/StudioCliReplaceArtworkSchema";
import type { StudioCliReplaceArtworkResultSchema } from "~/resource-authoring/schema/StudioCliReplaceArtworkResultSchema";
export interface LocalServerAdmission {
	readonly token: string;
	readonly importFn:
		| ((input: StudioCliImportSchema.Type) => Promise<StudioCliImportResultSchema.Type>)
		| undefined;
	readonly replaceArtworkFn?: (
		input: StudioCliReplaceArtworkSchema.Type,
	) => Promise<Result.Result<StudioCliReplaceArtworkResultSchema.Type, ProjectRepositoryError>>;
}
