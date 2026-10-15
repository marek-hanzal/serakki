import { match } from "ts-pattern";
import { getRotatingFileSink } from "@logtape/file";
import {
	configureSync,
	disposeSync,
	getLogger,
	jsonLinesFormatter,
	type LogRecord,
	type Logger,
} from "@logtape/logtape";
import { app, shell } from "electron";
import { Effect } from "effect";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { DiagnosticLogFiles } from "~shared/DiagnosticLogMetadata";

import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";

const MAX_FILE_BYTES = 5 * 1_024 * 1_024;
const MAX_FILES = 4;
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

const LastGameSchema = z
	.object({
		packageId: z.string().min(1),
		contentHash: z.string().min(1),
		version: z.string().min(1),
		serakki: z.string().min(1),
	})
	.strict();

const redactDiagnosticValueFn = (
	value: DiagnosticValueSchema.Type,
	key?: string,
): DiagnosticValueSchema.Type => {
	if (key !== undefined && sensitiveDiagnosticKeys.has(key.toLowerCase())) return "<redacted>";
	if (typeof value === "string") return value;
	if (Array.isArray(value)) return value.map((entry) => redactDiagnosticValueFn(entry));
	if (value === null || typeof value !== "object") return value;
	return Object.fromEntries(
		Object.entries(value).map(([entryKey, entry]) => [
			entryKey,
			redactDiagnosticValueFn(entry, entryKey),
		]),
	);
};

const sanitizeDiagnosticRecordFn = (
	record: DiagnosticRecordSchema.Type,
): DiagnosticRecordSchema.Type => ({
	...record,
	...(record.data === undefined
		? {}
		: {
				data: Object.fromEntries(
					Object.entries(record.data).map(([key, value]) => [
						key,
						redactDiagnosticValueFn(value, key),
					]),
				),
			}),
});

const formatApplicationLogRecordFn = (
	record: LogRecord,
	runtimeIdentity: string,
	includeDetails: boolean,
): string => {
	const message =
		typeof record.rawMessage === "string" ? record.rawMessage : record.message.join("");
	const body = typeof record.properties.body === "string" ? record.properties.body.trim() : "";
	const detail = includeDetails || body === "" ? body : "Details omitted from support log.";
	return `# ${new Date(record.timestamp).toISOString()} [${String(record.level).toUpperCase()}] - ${message}\n\n${runtimeIdentity}\n\n${detail}${detail === "" ? "" : "\n"}\n`;
};

const writeRecordFn = (logger: Logger, record: DiagnosticRecordSchema.Type) => {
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
};

const writeApplicationRecordFn = (logger: Logger, record: ApplicationLogRecordSchema.Type) => {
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
};

const readLastGameFn = (
	record: DiagnosticRecordSchema.Type,
): DiagnosticLog.LastGame | undefined => {
	if (record.event !== "session-started") return undefined;
	const candidate = {
		packageId: record.data?.packageId,
		contentHash: record.data?.contentHash,
		version: record.data?.gameVersion,
		serakki: record.data?.serakki,
	};
	const parsed = LastGameSchema.safeParse(candidate);
	return parsed.success ? parsed.data : undefined;
};

export const createDiagnosticLogFx = Effect.fn("createDiagnosticLogFx")((directoryPath: string) =>
	Effect.sync((): DiagnosticLog => {
		mkdirSync(directoryPath, {
			recursive: true,
		});
		const runtimeIdentity = `Serakki v${SerakkiAppVersion} · ${app.isPackaged ? "packaged" : "development"} · ${process.platform} ${process.arch}`;
		configureSync({
			reset: true,
			sinks: {
				application: getRotatingFileSink(
					join(directoryPath, DiagnosticLogFiles.application),
					{
						bufferSize: 0,
						formatter: (record) =>
							formatApplicationLogRecordFn(record, runtimeIdentity, false),
						maxFiles: MAX_FILES,
						maxSize: MAX_FILE_BYTES,
					},
				),
				localApplication: getRotatingFileSink(join(directoryPath, "application.md"), {
					bufferSize: 0,
					formatter: (record) =>
						formatApplicationLogRecordFn(record, runtimeIdentity, true),
					maxFiles: MAX_FILES,
					maxSize: MAX_FILE_BYTES,
				}),
				editorMcp: getRotatingFileSink(join(directoryPath, "editor-mcp.md"), {
					bufferSize: 0,
					formatter: (record) =>
						formatApplicationLogRecordFn(record, runtimeIdentity, true),
					maxFiles: MAX_FILES,
					maxSize: MAX_FILE_BYTES,
				}),
				diagnostics: getRotatingFileSink(join(directoryPath, DiagnosticLogFiles.session), {
					bufferSize: 0,
					formatter: jsonLinesFormatter,
					maxFiles: MAX_FILES,
					maxSize: MAX_FILE_BYTES,
				}),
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
		const lastGamePath = join(directoryPath, DiagnosticLogFiles.lastGame);
		let closed = false;

		return {
			directoryPath,
			writeFx: (record) =>
				Effect.try(() => {
					if (closed) return;
					const lastGame = readLastGameFn(record);
					if (lastGame !== undefined)
						writeFileSync(lastGamePath, `${JSON.stringify(lastGame, null, 2)}\n`);
					writeRecordFn(logger, sanitizeDiagnosticRecordFn(record));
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
				Effect.try(() => {
					if (closed) return;
					writeApplicationRecordFn(applicationLogger, record);
				}),
			readLastGameFx: Effect.sync(() => {
				try {
					return LastGameSchema.parse(JSON.parse(readFileSync(lastGamePath, "utf8")));
				} catch {
					return null;
				}
			}),
			snapshotFx: Effect.tryPromise({
				try: async () => {
					const entries = await readdir(directoryPath, {
						withFileTypes: true,
					});
					const names = entries
						.filter(
							(entry) =>
								entry.isFile() &&
								/^(?:support\.md|support\.jsonl)(?:\.\d+)?$/u.test(entry.name),
						)
						.map((entry) => entry.name)
						.sort();
					return Promise.all(
						names.map(async (name) => ({
							name,
							bytes: Uint8Array.from(await readFile(join(directoryPath, name))),
						})),
					);
				},
				catch: (cause) => cause,
			}),
			openDirectoryFx: Effect.tryPromise({
				try: async () => {
					const error = await shell.openPath(directoryPath);
					if (error !== "") throw new Error(error);
				},
				catch: (cause) => cause,
			}),
			closeFx: Effect.try(() => {
				if (closed) return;
				closed = true;
				disposeSync();
			}),
		};
	}),
);
