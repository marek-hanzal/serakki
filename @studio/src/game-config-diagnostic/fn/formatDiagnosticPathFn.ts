import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";

/** Keep exact object keys and numeric indices distinct in one diagnostic text line. */
export const formatDiagnosticPathFn = (path: readonly PropertyKey[]): string =>
	escapeJsonLineSeparatorsFn(
		JSON.stringify(
			path.map((segment) => (typeof segment === "symbol" ? String(segment) : segment)),
		),
	);
