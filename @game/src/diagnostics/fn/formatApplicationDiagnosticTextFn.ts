import { APPLICATION_LOG_BODY_MAX_LENGTH } from "~/diagnostics/constant/APPLICATION_LOG_BODY_MAX_LENGTH";
import { type ApplicationLogRecordSchema } from "~/diagnostics/schema/ApplicationLogRecordSchema";
import type { DiagnosticValueSchema } from "~/diagnostics/schema/DiagnosticValueSchema";
import { toDiagnosticValueResultFn } from "~/diagnostics/fn/toDiagnosticValueResultFn";
import { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
const VALUE_TRUNCATION_MARKER = "... diagnostic value truncated during normalization";
const TEXT_TRUNCATION_MARKER = "... diagnostic text truncated during formatting";

export namespace formatApplicationDiagnosticTextFn {
	export interface Props {
		readonly value: unknown;
		readonly prefix?: string;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
	}
}

const formatStackFn = (stack: string): readonly string[] => {
	const lines = stack.split(/\r?\n/).filter((line) => line.trim().length > 0);
	if (lines.length <= 1) return lines;
	const message = lines[0] ?? "Error";
	const frames = lines.slice(1);
	const serakkiFrames = frames.filter(
		(line) =>
			line.includes("/src/") ||
			line.includes("/electron/") ||
			line.includes(".out/desktop/build"),
	);
	const retained = serakkiFrames.length === 0 ? frames.slice(0, 4) : serakkiFrames.slice(0, 8);
	const omitted = frames.length - retained.length;
	return [
		message,
		...retained,
		...(omitted === 0
			? []
			: [
					`... ${omitted} internal or external stack frames omitted`,
				]),
	];
};

const appendArrayFn = (
	lines: string[],
	value: readonly DiagnosticValueSchema.Type[],
	indent: string,
	prefix: string,
) => {
	lines.push(prefix);
	if (value.length === 0) {
		lines.push(`${indent}  (none)`);
		return;
	}
	for (const entry of value) {
		if (entry === null || typeof entry !== "object") {
			if (typeof entry === "string" && entry.includes("\n")) {
				lines.push(`${indent}  -`);
				for (const line of entry.split(/\r?\n/)) lines.push(`${indent}    ${line}`);
			} else {
				lines.push(`${indent}  - ${String(entry)}`);
			}
			continue;
		}
		lines.push(`${indent}  -`);
		appendValueFn(lines, entry, `${indent}    `);
	}
};

const appendValueFn = (
	lines: string[],
	value: DiagnosticValueSchema.Type,
	indent: string,
	label?: string,
) => {
	const prefix = label === undefined ? indent : `${indent}${label}:`;
	if (value === null || typeof value === "boolean" || typeof value === "number") {
		lines.push(`${prefix}${label === undefined ? "" : " "}${String(value)}`);
		return;
	}
	if (typeof value === "string") {
		if (label === "stack") {
			lines.push(prefix);
			for (const stackLine of formatStackFn(value)) lines.push(`${indent}  ${stackLine}`);
			return;
		}
		if (value.includes("\n")) {
			lines.push(prefix);
			for (const line of value.split(/\r?\n/)) lines.push(`${indent}  ${line}`);
			return;
		}
		lines.push(`${prefix}${label === undefined ? "" : " "}${value}`);
		return;
	}
	if (Array.isArray(value)) {
		appendArrayFn(lines, value, indent, prefix);
		return;
	}
	if (label !== undefined) lines.push(prefix);
	const childIndent = label === undefined ? indent : `${indent}  `;
	const entries = Object.entries(value);
	if (entries.length === 0) {
		lines.push(`${childIndent}(none)`);
		return;
	}
	for (const [key, entry] of entries) appendValueFn(lines, entry, childIndent, key);
};

/** Formats bounded diagnostics for human logs without exposing JSON syntax. */
const formatDiagnosticValueTextFn = (value: DiagnosticValueSchema.Type): string => {
	const lines: string[] = [];
	appendValueFn(lines, value, "");
	return lines.join("\n");
};

const appendMarkersFn = (text: string, markers: ReadonlyArray<string>): string => {
	if (markers.length === 0) return text;
	const suffix = `\n${markers.join("\n")}`;
	return `${text.slice(0, APPLICATION_LOG_BODY_MAX_LENGTH - suffix.length).trimEnd()}${suffix}`;
};

/** Normalizes unknown application evidence and renders every truncation within the IPC limit. */
export const formatApplicationDiagnosticTextFn = ({
	value,
	prefix,
	pathRoots,
}: formatApplicationDiagnosticTextFn.Props): string => {
	const normalized = toDiagnosticValueResultFn(value);
	const detail = formatDiagnosticValueTextFn(normalized.value);
	const formatted = prefix === undefined ? detail : `${prefix}\n\n${detail}`;
	const text = redactDiagnosticPathsFn(formatted, pathRoots);
	const markers = [
		...(normalized.truncated
			? [
					VALUE_TRUNCATION_MARKER,
				]
			: []),
		...(text.length + (normalized.truncated ? VALUE_TRUNCATION_MARKER.length + 1 : 0) >
		APPLICATION_LOG_BODY_MAX_LENGTH
			? [
					TEXT_TRUNCATION_MARKER,
				]
			: []),
	];
	return appendMarkersFn(text, markers) satisfies ApplicationLogRecordSchema.Type["body"];
};
