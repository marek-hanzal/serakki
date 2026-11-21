import { Data } from "effect";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import type { DiagnosticPathSchema } from "~studio/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";

/** One canonical studio-project repository operation failed. */
export class ProjectRepositoryError extends Data.TaggedError("StudioProjectRepositoryError")<{
	readonly operation: ProjectRepositoryOperation;
	readonly reason?: "revision-conflict" | "snapshot-conflict" | "published-id";
	readonly message: string;
	readonly diagnostics?: GameDiagnosticsSchema.Type;
	readonly resourceUsagePaths?: readonly DiagnosticPathSchema.Type[];
	readonly cause?: unknown;
}> {}
