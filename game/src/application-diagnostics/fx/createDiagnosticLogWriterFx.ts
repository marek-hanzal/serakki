import { match } from "ts-pattern";
import { Clock, Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { DiagnosticLastGameSchema } from "~/application-diagnostics/schema/DiagnosticLastGameSchema";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import { DiagnosticLogFiles } from "~/application-diagnostics/constant/DiagnosticLogFiles";
import { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";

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

const formatApplicationLogRecordFn = (
	record: ApplicationLogRecordSchema.Type,
	timestamp: number,
	runtimeIdentity: string,
	includeDetails: boolean,
	pathRoots: readonly redactDiagnosticPathsFn.Root[],
): string => {
	const body = record.body.trim();
	const detail = includeDetails || body === "" ? body : "Details omitted from support log.";
	return redactDiagnosticPathsFn(
		`# ${new Date(timestamp).toISOString()} [${record.level.toUpperCase()}] - ${record.message}\n\n${runtimeIdentity}\n\n${detail}${detail === "" ? "" : "\n"}\n`,
		pathRoots,
	);
};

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

const readLastGameFn = (
	record: DiagnosticRecordSchema.Type,
): DiagnosticLastGameSchema.Type | undefined => {
	if (record.event !== "session-started") return undefined;
	const candidate = {
		packageId: record.data?.packageId,
		contentHash: record.data?.contentHash,
		version: record.data?.gameVersion,
		serakki: record.data?.serakki,
	};
	const parsed = DiagnosticLastGameSchema.safeParse(candidate);
	return parsed.success ? parsed.data : undefined;
};

/** Owns diagnostic encoding and redaction; the native host supplies synchronous bounded file writes. */
export const createDiagnosticLogWriterFx = Effect.fn("createDiagnosticLogWriterFx")(function* ({
	runtimeIdentity,
	writeFileFn,
	writeLastGameFn,
	pathRoots = [],
}: createDiagnosticLogWriterFx.Props) {
	const clock = yield* Clock.Clock;
	let closed = false;
	return {
		writeFx: (record) =>
			Effect.try(() => {
				if (closed) return;
				const sanitized = sanitizeDiagnosticRecordFn(record, pathRoots);
				const lastGame = readLastGameFn(sanitized);
				if (lastGame !== undefined)
					writeLastGameFn(`${JSON.stringify(lastGame, null, 2)}\n`);
				writeFileFn(
					DiagnosticLogFiles.session,
					formatDiagnosticLogRecordFn(sanitized, clock.currentTimeMillisUnsafe()),
				);
			}),
		writeStudioMcpFx: (record) =>
			Effect.try(() => {
				if (closed) return;
				const level = match(record.level)
					.with("debug", "info", () => "info" as const)
					.otherwise(() => "warning" as const);
				writeFileFn(
					DiagnosticLogFiles.studioMcp,
					formatApplicationLogRecordFn(
						{
							...record,
							level,
							body: record.body.slice(0, 64 * 1024),
						},
						clock.currentTimeMillisUnsafe(),
						runtimeIdentity,
						true,
						pathRoots,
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
	} satisfies Pick<
		DiagnosticLog,
		"writeFx" | "writeApplicationFx" | "writeStudioMcpFx" | "closeFx"
	>;
});

export namespace createDiagnosticLogWriterFx {
	export interface Props {
		readonly runtimeIdentity: string;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
		readonly writeFileFn: (name: string, contents: string) => void;
		readonly writeLastGameFn: (contents: string) => void;
	}
}
