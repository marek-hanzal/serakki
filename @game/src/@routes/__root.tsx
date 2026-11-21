import { createDocumentRootRouteFn } from "~/routing/fn/createDocumentRootRouteFn";
import stylesheetUrl from "~/main.css?url";

export const Route = createDocumentRootRouteFn({
	favicon: "icon-512.png",
	failureStylesheetUrl: stylesheetUrl,
});
