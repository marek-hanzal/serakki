import { DiagnosticLogFiles } from "~shared/DiagnosticLogMetadata";

/** Canonical diagnostic object MIME identity is shared by grant acquisition and publication. */
export const readDiagnosticFileContentTypeFn = (name: string): string => {
	if (name === DiagnosticLogFiles.lastGame) return "application/json";
	if (name.startsWith(DiagnosticLogFiles.session)) return "application/x-ndjson";
	return "text/markdown";
};
