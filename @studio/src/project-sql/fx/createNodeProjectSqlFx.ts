import { Worker } from "node:worker_threads";
import { Effect } from "effect";
import { ProjectSqlError } from "~studio/project-sql/error/ProjectSqlError";
import { createProjectSqlClientFx } from "~studio/project-sql/fx/createProjectSqlClientFx";
import { NodeProjectSqlWorkerUrl } from "~studio/project-sql/worker/NodeProjectSqlWorkerUrl";
import type { ProjectSql } from "~studio/project-sql/type/ProjectSql";

export const createNodeProjectSqlFx = createProjectSqlClientFx(
	Effect.try({
		try: (): ProjectSql.Host => {
			const worker = new Worker(NodeProjectSqlWorkerUrl, {
				execArgv: NodeProjectSqlWorkerUrl.pathname.endsWith(".ts")
					? [
							"--import",
							import.meta.resolve("tsx"),
						]
					: [],
			});
			return {
				postMessageFn: (request) => worker.postMessage(request),
				subscribeFn: (replyFn, failFn) => {
					worker.on("message", replyFn);
					worker.on("error", (error) =>
						failFn(error instanceof Error ? error.message : String(error)),
					);
					worker.on("exit", (code) => failFn(`SQL worker exited (${code}).`));
				},
				terminateFn: async () => {
					await worker.terminate();
				},
			};
		},
		catch: (cause) =>
			new ProjectSqlError({
				message: `SQL worker could not start: ${String(cause)}`,
			}),
	}),
);
