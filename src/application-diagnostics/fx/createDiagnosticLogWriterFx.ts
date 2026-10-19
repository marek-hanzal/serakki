import { match } from "ts-pattern";
import {
	configureSync,
	disposeSync,
	getLogger,
	jsonLinesFormatter,
	type LogRecord,
	type Logger,
	type Sink,
	type TextFormatter,
} from "@logtape/logtape";
import { Effect } from "effect";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { DiagnosticLastGameSchema } from "~/application-diagnostics/schema/DiagnosticLastGameSchema";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import { DiagnosticLogFiles } from "~shared/DiagnosticLogMetadata";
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
	record: LogRecord,
	runtimeIdentity: string,
	includeDetails: boolean,
	pathRoots: readonly redactDiagnosticPathsFn.Root[],
): string => {
	const message =
		typeof record.rawMessage === "string" ? record.rawMessage : record.message.join("");
	const body = typeof record.properties.body === "string" ? record.properties.body.trim() : "";
	const detail = includeDetails || body === "" ? body : "Details omitted from support log.";
	return redactDiagnosticPathsFn(
		`# ${new Date(record.timestamp).toISOString()} [${String(record.level).toUpperCase()}] - ${message}\n\n${runtimeIdentity}\n\n${detail}${detail === "" ? "" : "\n"}\n`,
		pathRoots,
	);
};

const emitDiagnosticRecordFx = Effect.fn("emitDiagnosticRecordFx")(
	(logger: Logger, record: DiagnosticRecordSchema.Type) =>
		Effect.try(() => {
			const properties = {
				event: record.event,
				...(record.sessionId === undefined
					? {}
					: {
							sessionId: record.sessionId,
						}),
				...record.data,
			};
			const [category, ...subcategory] = record.category;
			const eventLogger = logger.getChild([
				category,
				...subcategory,
			]);
			match(record.level)
				.with("debug", () => eventLogger.debug(record.event, properties))
				.with("info", () => eventLogger.info(record.event, properties))
				.with("warning", () => eventLogger.warn(record.event, properties))
				.with("error", () => eventLogger.error(record.event, properties))
				.with("fatal", () => eventLogger.fatal(record.event, properties))
				.exhaustive();
		}),
);

const emitApplicationRecordFx = Effect.fn("emitApplicationRecordFx")(
	(logger: Logger, record: ApplicationLogRecordSchema.Type) =>
		Effect.try(() => {
			const properties = {
				body: record.body,
			};
			match(record.level)
				.with("debug", () => logger.debug(record.message, properties))
				.with("info", () => logger.info(record.message, properties))
				.with("warning", () => logger.warn(record.message, properties))
				.with("error", () => logger.error(record.message, properties))
				.with("fatal", () => logger.fatal(record.message, properties))
				.exhaustive();
		}),
);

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

/** One canonical record, redaction and file-format owner for native and cloud diagnostic sinks. */
export const createDiagnosticLogWriterFx = Effect.fn("createDiagnosticLogWriterFx")(function* ({
	runtimeIdentity,
	createSinkFn,
	writeLastGameFn,
	pathRoots = [],
}: createDiagnosticLogWriterFx.Props) {
	return yield* Effect.sync(() => {
		configureSync({
			reset: true,
			sinks: {
				application: createSinkFn(DiagnosticLogFiles.application, (record) =>
					formatApplicationLogRecordFn(record, runtimeIdentity, false, pathRoots),
				),
				localApplication: createSinkFn(DiagnosticLogFiles.localApplication, (record) =>
					formatApplicationLogRecordFn(record, runtimeIdentity, true, pathRoots),
				),
				editorMcp: createSinkFn(DiagnosticLogFiles.editorMcp, (record) =>
					formatApplicationLogRecordFn(record, runtimeIdentity, true, pathRoots),
				),
				diagnostics: createSinkFn(DiagnosticLogFiles.session, (record) =>
					jsonLinesFormatter(record),
				),
			},
			loggers: [
				{
					category: "serakkiEditorMcp",
					lowestLevel: "debug",
					parentSinks: "override",
					sinks: [
						"editorMcp",
					],
				},
				{
					category: "serakkiApplication",
					lowestLevel: "debug",
					parentSinks: "override",
					sinks: [
						"application",
						"localApplication",
					],
				},
				{
					category: "serakki",
					lowestLevel: "debug",
					parentSinks: "override",
					sinks: [
						"diagnostics",
					],
				},
				{
					category: "logtape",
					lowestLevel: null,
					parentSinks: "override",
					sinks: [],
				},
			],
		});
		const logger = getLogger("serakki");
		const applicationLogger = getLogger("serakkiApplication");
		let closed = false;
		return {
			writeFx: (record) =>
				Effect.gen(function* () {
					if (closed) return;
					const sanitized = yield* Effect.try(() => {
						const sanitized = sanitizeDiagnosticRecordFn(record, pathRoots);
						const lastGame = readLastGameFn(sanitized);
						if (lastGame !== undefined)
							writeLastGameFn(`${JSON.stringify(lastGame, null, 2)}\n`);
						return sanitized;
					});
					yield* emitDiagnosticRecordFx(logger, sanitized);
				}),
			writeEditorMcpFx: (record) =>
				Effect.try(() => {
					if (closed) return;
					const logger = getLogger("serakkiEditorMcp");
					const properties = {
						body: record.body.slice(0, 64 * 1024),
					};
					if (
						record.level === "warning" ||
						record.level === "error" ||
						record.level === "fatal"
					)
						logger.warn(record.message, properties);
					else logger.info(record.message, properties);
				}),
			writeApplicationFx: (record) =>
				Effect.suspend(() =>
					closed ? Effect.void : emitApplicationRecordFx(applicationLogger, record),
				),
			closeFx: Effect.try(() => {
				if (closed) return;
				closed = true;
				disposeSync();
			}),
		} satisfies Pick<
			DiagnosticLog,
			"writeFx" | "writeApplicationFx" | "writeEditorMcpFx" | "closeFx"
		>;
	});
});

export namespace createDiagnosticLogWriterFx {
	export interface Props {
		readonly runtimeIdentity: string;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
		readonly createSinkFn: (name: string, formatter: TextFormatter) => Sink;
		readonly writeLastGameFn: (contents: string) => void;
	}
}
