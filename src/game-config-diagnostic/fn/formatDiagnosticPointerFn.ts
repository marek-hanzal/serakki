import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";

/** Render a canonical diagnostic address as an RFC 6901 pointer for Studio. */
export const formatDiagnosticPointerFn = (path: DiagnosticPathSchema.Type): string =>
	path.map((part) => `/${String(part).replaceAll("~", "~0").replaceAll("/", "~1")}`).join("");
