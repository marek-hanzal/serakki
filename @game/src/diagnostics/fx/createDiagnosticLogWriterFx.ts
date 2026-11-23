import { Clock, Effect } from "effect";
import { DiagnosticLogFiles } from "~/diagnostics/constant/DiagnosticLogFiles";
import { formatApplicationLogRecordFn } from "~/diagnostics/fn/formatApplicationLogRecordFn";
import { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
import type { DiagnosticRecordSchema } from "~/diagnostics/schema/DiagnosticRecordSchema";
import type { DiagnosticValueSchema } from "~/diagnostics/schema/DiagnosticValueSchema";
import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";

const sensitiveDiagnosticKeys = new Set([
	"authorization",
	"cause",
	"email",
	"error",
	"home",
	"message",
	"path",
	"projectid",
	"commitprojectid",
	"pathname",
	"root",
	"secret",
	"stack",
	"token",
]);

const redactDiagnosticValueFn = (
	value: DiagnosticValueSchema.Type,
	pathRoots: readonly redactDiagnosticPathsFn.Root[],
	key?: string,
): DiagnosticValueSchema.Type => {
	if (key !== undefined && sensitiveDiagnosticKeys.has(key.toLowerCase())) return "<redacted>";
	if (typeof value === "string") return redactDiagnosticPathsFn(value, pathRoots);
	if (Array.isArray(value))
		return value.map((entry) => redactDiagnosticValueFn(entry, pathRoots));
	if (value === null || typeof value !== "object") return value;
	return Object.fromEntries(
		Object.entries(value).map(([entryKey, entry]) => [
			redactDiagnosticPathsFn(entryKey, pathRoots),
			redactDiagnosticValueFn(entry, pathRoots, entryKey),
		]),
	);
};

const sanitizeDiagnosticRecordFn = (
	record: DiagnosticRecordSchema.Type,
	pathRoots: readonly redactDiagnosticPathsFn.Root[],
): DiagnosticRecordSchema.Type => ({
	...record,
	category: record.category.map((category) => redactDiagnosticPathsFn(category, pathRoots)),
	event: redactDiagnosticPathsFn(record.event, pathRoots),
	...(record.sessionId === undefined
		? {}
		: {
				sessionId: redactDiagnosticPathsFn(record.sessionId, pathRoots),
			}),
	...(record.data === undefined
		? {}
		: {
				data: Object.fromEntries(
					Object.entries(record.data).map(([key, value]) => [
						redactDiagnosticPathsFn(key, pathRoots),
						redactDiagnosticValueFn(value, pathRoots, key),
					]),
				),
			}),
});

const formatDiagnosticLogRecordFn = (record: DiagnosticRecordSchema.Type, timestamp: number) =>
	JSON.stringify({
		"@timestamp": new Date(timestamp).toISOString(),
		level: record.level.toUpperCase(),
		message: record.event,
		logger: [
			"serakki",
			...record.category,
		].join("."),
		properties: {
			event: record.event,
			...(record.sessionId === undefined
				? {}
				: {
						sessionId: record.sessionId,
					}),
			...record.data,
		},
	}).replace(
		/\p{Cc}/gu,
		(character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
	) + "\n";

/** Owns diagnostic encoding and redaction; the native host supplies synchronous bounded file writes. */
export const createDiagnosticLogWriterFx = Effect.fn("createDiagnosticLogWriterFx")(function* ({
	runtimeIdentity,
	writeFileFn,
	pathRoots = [],
}: createDiagnosticLogWriterFx.Props) {
	const clock = yield* Clock.Clock;
	let closed = false;
	return {
		writeFx: (record) =>
			Effect.try(() => {
				if (closed) return;
				writeFileFn(
					DiagnosticLogFiles.session,
					formatDiagnosticLogRecordFn(
						sanitizeDiagnosticRecordFn(record, pathRoots),
						clock.currentTimeMillisUnsafe(),
					),
				);
			}),
		writeApplicationFx: (record) =>
			Effect.try(() => {
				if (closed) return;
				const timestamp = clock.currentTimeMillisUnsafe();
				const failures: unknown[] = [];
				// A support-file failure must not suppress the full local failure evidence.
				for (const name of [
					DiagnosticLogFiles.application,
					DiagnosticLogFiles.localApplication,
				]) {
					try {
						writeFileFn(
							name,
							formatApplicationLogRecordFn(
								record,
								timestamp,
								runtimeIdentity,
								name === DiagnosticLogFiles.localApplication,
								pathRoots,
							),
						);
					} catch (cause) {
						failures.push(cause);
					}
				}
				if (failures.length > 0)
					throw new AggregateError(failures, "Could not write application diagnostics.");
			}),
		closeFx: Effect.sync(() => {
			closed = true;
		}),
	} satisfies Pick<DiagnosticLog, "writeFx" | "writeApplicationFx" | "closeFx">;
});

export namespace createDiagnosticLogWriterFx {
	export interface Props {
		readonly runtimeIdentity: string;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
		readonly writeFileFn: (name: string, contents: string) => void;
	}
}
