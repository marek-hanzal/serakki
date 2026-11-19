import { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";

export const formatApplicationLogRecordFn = (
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
