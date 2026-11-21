import { createDocumentRootRouteFn } from "~/application-shell/route/createDocumentRootRouteFn";
import { NavigationProgress } from "~studio/application-shell/ui/NavigationProgress";
import stylesheetUrl from "~studio/main.css?url";

export const Route = createDocumentRootRouteFn({
	favicon: "icon-512.png",
	failureStylesheetUrl: stylesheetUrl,
	navigationProgress: <NavigationProgress scope="studio-shell" />,
});
