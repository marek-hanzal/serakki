import { Effect } from "effect";
import { createProjectSqlFx } from "~/project-sql/fx/createProjectSqlFx";
import type { ProjectSql } from "~/project-sql/type/ProjectSql";

const owner = await Effect.runPromise(createProjectSqlFx());
self.onmessage = ({ data }: MessageEvent<ProjectSql.Request>) => {
	void Effect.runPromise(owner.handleFx(data)).then(
		(text) =>
			self.postMessage({
				requestId: data.requestId,
				status: "success",
				text,
			} satisfies ProjectSql.Response),
		(cause: unknown) =>
			self.postMessage({
				requestId: data.requestId,
				status: "error",
				message: cause instanceof Error ? cause.message : String(cause),
			} satisfies ProjectSql.Response),
	);
};
