import type { Effect } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectSqlQuerySchema } from "~studio/project-sql/schema/ProjectSqlQuerySchema";
import type { ProjectSqlError } from "~studio/project-sql/error/ProjectSqlError";

export interface ProjectSql {
	readonly executeFx: (
		source: ProjectSql.Source,
		command: ProjectSql.Command,
	) => Effect.Effect<string, ProjectSqlError>;
	readonly closeFx: Effect.Effect<void>;
	readonly closeSyncFn: () => void;
}

export namespace ProjectSql {
	export type Source = Pick<ProjectPayloadSchema.Type, "projectId" | "revision" | "config">;
	export type Command =
		| {
				readonly kind: "schema";
		  }
		| ({
				readonly kind: "query";
				readonly format: "text" | "jsonl";
		  } & ProjectSqlQuerySchema.Type);
	export type Request = {
		readonly requestId: number;
	} & (
		| {
				readonly kind: "publish";
				readonly source: Source;
		  }
		| Command
	);
	export type Response = {
		readonly requestId: number;
	} & (
		| {
				readonly status: "success";
				readonly text: string;
		  }
		| {
				readonly status: "error";
				readonly message: string;
		  }
	);
	/** Host-specific transport; the domain client owns admission, cancellation and publication. */
	export interface Host {
		readonly postMessageFn: (request: Request) => void;
		readonly subscribeFn: (
			replyFn: (response: Response) => void,
			failFn: (message: string) => void,
		) => void;
		readonly terminateFn: () => void | Promise<void>;
	}
}
