import { Effect } from "effect";
import { ProjectSqlError } from "~/project-sql/error/ProjectSqlError";
import { createProjectSqlClientFx } from "~/project-sql/fx/createProjectSqlClientFx";
import type { ProjectSql } from "~/project-sql/type/ProjectSql";
import workerUrl from "~/project-sql/worker/projectSql.browser.worker.ts?worker&url";

export const createBrowserProjectSqlFx = createProjectSqlClientFx(
	Effect.try({
		try: (): ProjectSql.Host => {
			const bootstrap = URL.createObjectURL(
				new Blob(
					[
						`import ${JSON.stringify(new URL(workerUrl, import.meta.url).href)};`,
					],
					{
						type: "text/javascript",
					},
				),
			);
			let worker: Worker;
			try {
				worker = new Worker(bootstrap, {
					type: "module",
				});
			} catch (cause) {
				URL.revokeObjectURL(bootstrap);
				throw cause;
			}
			return {
				postMessageFn: (request) => worker.postMessage(request),
				subscribeFn: (replyFn, failFn) => {
					worker.onmessage = ({ data }: MessageEvent<ProjectSql.Response>) =>
						replyFn(data);
					worker.onerror = (event) => failFn(event.message);
					worker.onmessageerror = () =>
						failFn("SQL worker returned an unreadable response.");
				},
				terminateFn: () => {
					worker.terminate();
					URL.revokeObjectURL(bootstrap);
				},
			};
		},
		catch: (cause) =>
			new ProjectSqlError({
				message: `SQL browser worker could not start: ${String(cause)}`,
			}),
	}),
);
