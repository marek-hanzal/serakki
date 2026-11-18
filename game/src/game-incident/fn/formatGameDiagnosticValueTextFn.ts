import { type DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { formatDiagnosticValueTextFn } from "~/application-diagnostics/fn/formatDiagnosticValueTextFn";
/** Formats bounded diagnostic data without exposing JSON syntax or unbounded stack noise. */
export const formatGameDiagnosticValueTextFn = (value: DiagnosticValueSchema.Type): string => {
	return formatDiagnosticValueTextFn({
		value,
	});
};
