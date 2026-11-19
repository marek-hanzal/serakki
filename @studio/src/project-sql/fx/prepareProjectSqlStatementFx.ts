import type { Database, Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { Effect } from "effect";
import { ProjectSqlError } from "~studio/project-sql/error/ProjectSqlError";
import type { ProjectSqlQuerySchema } from "~studio/project-sql/schema/ProjectSqlQuerySchema";

/** Owns exact single-statement admission, bound values and statement finalization in the caller's Scope. */
export const prepareProjectSqlStatementFx = (
	sqlite: Sqlite3Static,
	db: Database,
	input: ProjectSqlQuerySchema.Type,
) =>
	Effect.acquireRelease(
		Effect.try({
			try: () => {
				const { capi, wasm } = sqlite;
				const dbPointer = db.pointer;
				if (dbPointer === undefined) throw new Error("SQL database is closed.");
				if (
					new TextEncoder().encode(input.query).byteLength > 65_536 ||
					input.query.includes("\0")
				)
					throw new Error("SQL must fit 64 KiB and contain no NUL bytes.");
				const [sqlPointer, sqlLength] = wasm.allocCString(input.query, true);
				const stack = wasm.pstack.pointer;
				let statement = 0;
				try {
					const statementPointer = wasm.pstack.allocPtr();
					const tailPointer = wasm.pstack.allocPtr();
					let position = sqlPointer;
					while (position < sqlPointer + sqlLength) {
						db.checkRc(
							capi.sqlite3_prepare_v3(
								dbPointer,
								position,
								sqlPointer + sqlLength - position,
								0,
								statementPointer,
								tailPointer,
							),
						);
						const next = wasm.peekPtr(statementPointer);
						position = wasm.peekPtr(tailPointer);
						if (next === 0) continue;
						if (statement !== 0) {
							capi.sqlite3_finalize(next);
							throw new Error("Exactly one SQL statement is allowed.");
						}
						statement = next;
					}
					if (
						statement === 0 ||
						!capi.sqlite3_stmt_readonly(statement) ||
						capi.sqlite3_column_count(statement) === 0
					)
						throw new Error(
							"Expected one read-only SELECT, WITH or EXPLAIN statement.",
						);
					if (capi.sqlite3_bind_parameter_count(statement) !== input.params.length)
						throw new Error(
							"params must match the statement's parameter count exactly.",
						);
					for (const [index, value] of input.params.entries()) {
						const parameter = index + 1;
						if (value === null)
							db.checkRc(capi.sqlite3_bind_null(statement, parameter));
						else if (typeof value === "string") {
							// Explicit UTF-8 length preserves embedded NULs; SQLite copies before this allocation is released.
							const [text, length] = wasm.allocCString(value, true);
							try {
								db.checkRc(
									capi.sqlite3_bind_text(
										statement,
										parameter,
										text,
										length,
										capi.SQLITE_TRANSIENT,
									),
								);
							} finally {
								wasm.dealloc(text);
							}
						} else if (typeof value === "boolean")
							db.checkRc(capi.sqlite3_bind_int(statement, parameter, Number(value)));
						else
							db.checkRc(
								Number.isSafeInteger(value)
									? capi.sqlite3_bind_int64(statement, parameter, BigInt(value))
									: capi.sqlite3_bind_double(statement, parameter, value),
							);
					}
					return statement;
				} catch (cause) {
					if (statement !== 0) capi.sqlite3_finalize(statement);
					throw cause;
				} finally {
					wasm.pstack.restore(stack);
					wasm.dealloc(sqlPointer);
				}
			},
			catch: (cause) =>
				new ProjectSqlError({
					message: cause instanceof Error ? cause.message : String(cause),
				}),
		}),
		(statement) =>
			Effect.sync(() => {
				sqlite.capi.sqlite3_finalize(statement);
			}),
	);
