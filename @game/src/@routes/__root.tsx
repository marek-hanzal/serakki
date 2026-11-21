import { createDocumentRootRouteFn } from "~/application-shell/fn/createDocumentRootRouteFn";
import stylesheetUrl from "~/main.css?url";

export const Route = createDocumentRootRouteFn({
	favicon: "icon-512.png",
	failureStylesheetUrl: stylesheetUrl,
});
