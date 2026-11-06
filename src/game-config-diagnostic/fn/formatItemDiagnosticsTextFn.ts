import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { formatDiagnosticPathFn } from "./formatDiagnosticPathFn";
import { formatDiagnosticPointerFn } from "./formatDiagnosticPointerFn";
import type { readItemDiagnosticsFn } from "./readItemDiagnosticsFn";

export namespace formatItemDiagnosticsTextFn {
	export interface Page {
		readonly page: number;
		readonly limit: number;
	}
}

/** One text representation for sharing and MCP; a paged view limits source lists explicitly. */
export const formatItemDiagnosticsTextFn = (
	report: readItemDiagnosticsFn.Report,
	pagination?: formatItemDiagnosticsTextFn.Page,
	pathFormat: "pointer" | "segments" = "pointer",
): string => {
	const formatPathFn =
		pathFormat === "segments" ? formatDiagnosticPathFn : formatDiagnosticPointerFn;
	const start = pagination === undefined ? 0 : (pagination.page - 1) * pagination.limit;
	const findings =
		pagination === undefined
			? report.findings
			: report.findings.slice(start, start + pagination.limit);
	const lines = [
		`Item Diagnostics — ${readSingleLineValueFn(report.itemTitle)} (${readSingleLineValueFn(report.itemUid)})`,
		`Project: ${readSingleLineValueFn(report.projectTitle)} (${readSingleLineValueFn(report.projectId)})`,
		`Accepted configuration revision: ${report.revision} (autosave may still be pending)`,
		`Config snapshot: ${report.snapshotId} (canonical config JSON)`,
		`Advisories: ${report.findings.length}. Non-blocking; fixes use normal authoring.`,
	];
	if (pagination !== undefined)
		lines.push(
			`Page: ${pagination.page} / ${Math.max(1, Math.ceil(report.findings.length / pagination.limit))}; limit: ${pagination.limit}; showing ${findings.length === 0 ? "0" : `${start + 1}–${start + findings.length}`} of ${report.findings.length}.`,
		);
	if (report.findings.length === 0)
		lines.push(
			"",
			"No supported pitfalls found. This is not proof of safe or complete gameplay.",
		);
	for (const [index, finding] of findings.entries()) {
		const sources = pagination === undefined ? finding.sources : finding.sources.slice(0, 8);
		lines.push(
			"",
			`${start + index + 1}. [advisory] ${finding.title}`,
			`Code: ${finding.code}; ID: ${readSingleLineValueFn(finding.id)}`,
			`Why: ${finding.detail}`,
			`Evidence / limits: ${finding.evidence}`,
			`Recommendation: ${finding.recommendation}`,
			...sources.map(
				(source) =>
					`  - ${source.label}: ${readSingleLineValueFn(formatPathFn(source.path))}`,
			),
			...(sources.length < finding.sources.length
				? [
						`  Sources shown: ${sources.length} of ${finding.sources.length}. Export the full text from Studio Diagnostics for every source.`,
					]
				: []),
		);
	}
	lines.push("", "Coverage and limits:", ...report.coverage.map((entry) => `- ${entry}`));
	return `${lines.join("\n")}\n`;
};
