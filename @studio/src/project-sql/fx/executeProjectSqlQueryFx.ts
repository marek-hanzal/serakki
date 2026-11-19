import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import type { Database, Sqlite3Static, SqlValue } from "@sqlite.org/sqlite-wasm";
import { Clock, Effect } from "effect";
import { ProjectSqlError } from "~studio/project-sql/error/ProjectSqlError";
import { prepareProjectSqlStatementFx } from "~studio/project-sql/fx/prepareProjectSqlStatementFx";
import type { ProjectSql } from "~studio/project-sql/type/ProjectSql";

const readValueFn = (value: SqlValue): string | number | null => {
	if (value === null || typeof value === "string" || typeof value === "number") return value;
	if (typeof value === "bigint") return value.toString();
	const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : value;
	return Array.from(bytes, (byte) => (byte & 255).toString(16).padStart(2, "0")).join("");
};

/** The execution budget covers prepare, VM work and bounded row serialization, including zero-row aggregates. */
export const executeProjectSqlQueryFx = (
	sqlite: Sqlite3Static,
	db: Database,
	source: ProjectSql.Source,
	command: Extract<
		ProjectSql.Command,
		{
			kind: "query";
		}
	>,
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const clock = yield* Clock.Clock;
			const deadline = clock.currentTimeMillisUnsafe() + 5000;
			const { capi } = sqlite;
			const dbPointer = db.pointer;
			if (dbPointer === undefined)
				return yield* Effect.fail(
					new ProjectSqlError({
						message: "SQL database is closed.",
					}),
				);
			yield* Effect.acquireRelease(
				Effect.sync(() =>
					capi.sqlite3_progress_handler(
						dbPointer,
						1000,
						() => Number(clock.currentTimeMillisUnsafe() >= deadline),
						0,
					),
				),
				() => Effect.sync(() => capi.sqlite3_progress_handler(dbPointer, 0, 0, 0)),
			);
			const statement = yield* prepareProjectSqlStatementFx(sqlite, db, command);
			return yield* Effect.try({
				// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The deadline and row limit guard statement execution. The byte checks bound both copying from WASM and the final encoded output, which can grow during escaping.
				try: () => {
					const encoder = new TextEncoder();
					const columns = Array.from(
						{
							length: capi.sqlite3_column_count(statement),
						},
						(_, index) => capi.sqlite3_column_name(statement, index),
					);
					if (new Set(columns).size !== columns.length)
						throw new Error("Duplicate output column names. Use distinct AS aliases.");
					const output: string[] =
						command.format === "jsonl"
							? []
							: [
									`Project: ${escapeJsonLineSeparatorsFn(JSON.stringify(source.projectId))} | Revision: ${source.revision}`,
									`| ${columns.map((column) => escapeJsonLineSeparatorsFn(JSON.stringify(column)).replaceAll("|", "\\|")).join(" | ")} |`,
									`| ${columns.map(() => "---").join(" | ")} |`,
								];
					let bytes = encoder.encode(output.join("\n")).byteLength;
					let rows = 0;
					while (true) {
						if (bytes > 262_100)
							throw new Error(
								"SQL exceeded 256 KiB output. Select fewer columns or smaller pages.",
							);
						if (clock.currentTimeMillisUnsafe() >= deadline)
							throw new Error("SQL exceeded its 5 second execution budget.");
						const result = capi.sqlite3_step(statement);
						if (result === capi.SQLITE_DONE) break;
						db.checkRc(result === capi.SQLITE_ROW ? capi.SQLITE_OK : result);
						if (++rows > 1000)
							throw new Error(
								"SQL exceeded 1000 rows. Use LIMIT, aggregates or smaller pages.",
							);
						// Reject oversized WASM values before copying them or expanding BLOBs to JS hex.
						let minimumRowBytes = 0;
						for (let index = 0; index < columns.length; index++) {
							const type = capi.sqlite3_column_type(statement, index);
							if (type === capi.SQLITE_BLOB || type === capi.SQLITE_TEXT)
								minimumRowBytes +=
									capi.sqlite3_column_bytes(statement, index) *
									(type === capi.SQLITE_BLOB ? 2 : 1);
							if (bytes + minimumRowBytes > 262_100)
								throw new Error(
									"SQL exceeded 256 KiB output. Select fewer columns or smaller pages.",
								);
						}
						const values = columns.map((_, index) => {
							// The SQLite JS wrapper maps zero-byte BLOBs to null; retain the raw SQL type.
							if (
								capi.sqlite3_column_type(statement, index) === capi.SQLITE_BLOB &&
								capi.sqlite3_column_bytes(statement, index) === 0
							)
								return "";
							const value = capi.sqlite3_column_js(statement, index);
							if (value === undefined)
								throw new Error("SQLite returned an unsupported value.");
							if (typeof value === "number" && !Number.isFinite(value))
								throw new Error(
									"Non-finite SQL number. CAST AS TEXT to inspect it.",
								);
							return readValueFn(value);
						});
						const row =
							command.format === "jsonl"
								? JSON.stringify(
										Object.fromEntries(
											columns.map((column, index) => [
												column,
												values[index],
											]),
										),
									)
								: `| ${values.map((value) => escapeJsonLineSeparatorsFn(JSON.stringify(value)).replaceAll("|", "\\|")).join(" | ")} |`;
						bytes += encoder.encode(row).byteLength + 1;
						if (bytes > 262_100)
							throw new Error(
								"SQL exceeded 256 KiB output. Select fewer columns or smaller pages.",
							);
						output.push(row);
					}
					if (command.format === "text") output.push(`${rows} row(s).`);
					return output.join("\n");
				},
				catch: (cause) =>
					new ProjectSqlError({
						message: cause instanceof Error ? cause.message : String(cause),
					}),
			});
		}).pipe(Effect.mapError((cause) => readQueryErrorFn(cause))),
	);

const readQueryErrorFn = (cause: ProjectSqlError) =>
	cause.message.includes("SQLITE_INTERRUPT") || cause.message.includes("interrupted")
		? new ProjectSqlError({
				message: "SQL exceeded its 5 second execution budget.",
			})
		: cause;
