import { Effect } from "effect";
import type { Context } from "hono";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";

interface Backend {
	readonly ownership:
		| {
				readonly type: "ready";
				readonly repository: ProjectRepositoryService;
		  }
		| {
				readonly type: "unavailable";
				readonly message: string;
		  };
	readonly diagnostics: Pick<DiagnosticLog, "writeApplicationFx">;
	readonly runPromiseFn: <Value>(effect: Effect.Effect<Value, never, never>) => Promise<Value>;
}

/** Hono invokes this callback; its supplied runtime bridge owns Effect execution and diagnostic precedence. */
export const createProjectRequestValidationHookFn =
	<
		Environment extends {
			readonly Variables: {
				readonly projectBackend: Backend;
			};
		},
	>(
		operation: ProjectRepositoryOperation,
	) =>
	async (
		result:
			| {
					readonly success: true;
			  }
			| {
					readonly success: false;
					readonly error: unknown;
			  },
		context: Context<Environment>,
	) => {
		if (result.success) return;
		const backend: Backend = context.get("projectBackend");
		const failure = await backend.runPromiseFn(
			executeEditorProjectRepositoryFx(
				operation,
				backend.ownership,
				backend.diagnostics,
				Effect.fail(
					new ProjectRepositoryError({
						operation,
						message: "The editor project request is invalid.",
						cause: result.error,
					}),
				),
				() => Effect.void,
			),
		);
		if (failure.type === "failure") return context.json(failure);
	};
