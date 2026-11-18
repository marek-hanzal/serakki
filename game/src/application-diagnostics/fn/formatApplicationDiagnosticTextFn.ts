import { APPLICATION_LOG_BODY_MAX_LENGTH } from "~/application-diagnostics/constant/APPLICATION_LOG_BODY_MAX_LENGTH";
import { type ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import { formatDiagnosticValueTextFn } from "~/application-diagnostics/fn/formatDiagnosticValueTextFn";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";
import { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";
const VALUE_TRUNCATION_MARKER = "... diagnostic value truncated during normalization";
const TEXT_TRUNCATION_MARKER = "... diagnostic text truncated during formatting";

export namespace formatApplicationDiagnosticTextFn {
	export interface Props {
		readonly value: unknown;
		readonly prefix?: string;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
	}
}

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
	const detail = formatDiagnosticValueTextFn({
		value: normalized.value,
	});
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
