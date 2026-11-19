import { parentPort } from "node:worker_threads";
import { Effect } from "effect";
import { createProjectSqlFx } from "~studio/project-sql/fx/createProjectSqlFx";
import type { ProjectSql } from "~studio/project-sql/type/ProjectSql";

const owner = await Effect.runPromise(createProjectSqlFx());
parentPort?.on("message", (request: ProjectSql.Request) => {
	void Effect.runPromise(owner.handleFx(request)).then(
		(text) =>
			parentPort?.postMessage({
				requestId: request.requestId,
				status: "success",
				text,
			} satisfies ProjectSql.Response),
		(cause: unknown) =>
			parentPort?.postMessage({
				requestId: request.requestId,
				status: "error",
				message: cause instanceof Error ? cause.message : String(cause),
			} satisfies ProjectSql.Response),
	);
});
