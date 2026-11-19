import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import sqlite3InitModule, { type Database, type Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { encodeGameConfigJsonFn } from "~studio/game-config/fn/encodeGameConfigJsonFn";
import { ProjectSqlDefinition } from "~studio/project-sql/constant/ProjectSqlDefinition";
import { ProjectSqlError } from "~studio/project-sql/error/ProjectSqlError";
import type { ProjectSql } from "~studio/project-sql/type/ProjectSql";
import { executeProjectSqlQueryFx } from "~studio/project-sql/fx/executeProjectSqlQueryFx";

const readErrorFn = (cause: unknown) =>
	new ProjectSqlError({
		message: cause instanceof Error ? cause.message : String(cause),
	});

/** Worker-local SQLite owner. Serial host admission keeps the old DB alive until its query finishes. */
export const createProjectSqlFx = Effect.fn("createProjectSqlFx")(function* () {
	const sqliteFx = yield* Effect.cached(
		Effect.tryPromise({
			try: () => sqlite3InitModule(),
			catch: readErrorFn,
		}),
	);
	let active:
		| {
				readonly db: Database;
				readonly sqlite: Sqlite3Static;
				readonly source: ProjectSql.Source;
				readonly schema: string;
		  }
		| undefined;
	const handleFx = (request: ProjectSql.Request): Effect.Effect<string, ProjectSqlError> =>
		Effect.gen(function* () {
			if (request.kind === "publish") {
				const sqlite = yield* sqliteFx;
				return yield* Effect.try({
					try: () => {
						const db = new sqlite.oo1.DB(":memory:");
						try {
							db.exec("PRAGMA temp_store=MEMORY;");
							db.transaction(() => {
								db.exec(ProjectSqlDefinition.bootstrap);
								db.exec({
									sql: "INSERT INTO project VALUES(?,?,?)",
									bind: [
										request.source.projectId,
										request.source.revision,
										encodeGameConfigJsonFn(request.source.config),
									],
								});
								const facts = compileGraphFactsFn(request.source.config);
								const nodes = db.prepare(
									"INSERT INTO graph_nodes VALUES(?,?,?,?,?,?)",
								);
								try {
									for (const node of facts.nodes)
										nodes
											.bind([
												node.id,
												node.kind,
												node.title,
												Number(node.missing),
												JSON.stringify(node.source),
												JSON.stringify(node),
											])
											.stepReset();
								} finally {
									nodes.finalize();
								}
								const operations = db.prepare(
									"INSERT INTO graph_operations VALUES(?,?,?,?,?,?,?,?)",
								);
								try {
									for (const operation of facts.operations) {
										const fields = match(operation)
											.with(
												{
													kind: "line",
												},
												({ data }) => ({
													lineUid: data.uid,
													productionUid: data.uid,
													executionType: "production",
												}),
											)
											.otherwise(() => ({
												lineUid: null,
												productionUid: null,
												executionType: null,
											}));
										operations
											.bind([
												operation.id,
												operation.owner,
												operation.kind,
												fields.lineUid,
												fields.productionUid,
												fields.executionType,
												JSON.stringify(operation.source),
												JSON.stringify(operation),
											])
											.stepReset();
									}
								} finally {
									operations.finalize();
								}
								const edges = db.prepare(
									"INSERT INTO graph_edges VALUES(?,?,?,?,?,?,?,?,?)",
								);
								try {
									for (const edge of facts.edges)
										edges
											.bind([
												edge.id,
												edge.from,
												edge.to,
												edge.kind,
												edge.operationId ?? null,
												edge.annotations.setId ?? null,
												edge.annotations.rollId ?? null,
												JSON.stringify(edge.source),
												JSON.stringify(edge),
											])
											.stepReset();
								} finally {
									edges.finalize();
								}
								db.exec(ProjectSqlDefinition.materialize);
							});
							const schema = [
								ProjectSqlDefinition.guide,
								...Object.entries(ProjectSqlDefinition.tables).map(
									([table, description]) => {
										const columns = db.selectObjects(
											"SELECT name,type,pk FROM pragma_table_info(?)",
											[
												table,
											],
										);
										return `${table}\n  ${description}\n  Columns: ${columns.map((column) => `${column.name}${column.type ? ` ${column.type}` : ""}${column.pk ? " PRIMARY KEY" : ""}`).join(", ")}`;
									},
								),
							].join("\n\n");
							db.exec("PRAGMA query_only=ON;");
							const { capi } = sqlite;
							const dbPointer = db.pointer;
							if (dbPointer === undefined) throw new Error("SQL database is closed.");
							capi.sqlite3_limit(
								dbPointer,
								capi.SQLITE_LIMIT_LENGTH,
								16 * 1024 * 1024,
							);
							capi.sqlite3_limit(dbPointer, capi.SQLITE_LIMIT_SQL_LENGTH, 65_536);
							capi.sqlite3_limit(dbPointer, capi.SQLITE_LIMIT_COLUMN, 128);
							capi.sqlite3_limit(dbPointer, capi.SQLITE_LIMIT_ATTACHED, 0);
							capi.sqlite3_limit(dbPointer, capi.SQLITE_LIMIT_VDBE_OP, 100_000);
							capi.sqlite3_set_authorizer(
								dbPointer,
								(_context, action, _name, functionName) => {
									if (
										action === capi.SQLITE_FUNCTION &&
										[
											"load_extension",
											"writefile",
											"readfile",
										].includes(String(functionName))
									)
										return capi.SQLITE_DENY;
									return action === capi.SQLITE_SELECT ||
										action === capi.SQLITE_READ ||
										action === capi.SQLITE_FUNCTION ||
										action === capi.SQLITE_RECURSIVE
										? capi.SQLITE_OK
										: capi.SQLITE_DENY;
								},
								0,
							);
							const previous = active;
							active = {
								db,
								sqlite,
								source: request.source,
								schema,
							};
							previous?.db.close();
							return "";
						} catch (cause) {
							db.close();
							throw cause;
						}
					},
					catch: readErrorFn,
				});
			}
			const captured = active;
			if (captured === undefined)
				return yield* Effect.fail(
					new ProjectSqlError({
						message: "Publish a project before querying SQL.",
					}),
				);
			const identity = `Project: ${readSingleLineValueFn(captured.source.projectId)} | Revision: ${captured.source.revision}`;
			if (request.kind === "schema") return `${identity}\n\n${captured.schema}`;
			return yield* executeProjectSqlQueryFx(
				captured.sqlite,
				captured.db,
				captured.source,
				request,
			);
		});
	return {
		handleFx,
		closeFx: Effect.sync(() => {
			active?.db.close();
			active = undefined;
		}),
	};
});
