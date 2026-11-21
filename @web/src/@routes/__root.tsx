import { createDocumentRootRouteFn } from "~/routing/fn/createDocumentRootRouteFn";
import stylesheetUrl from "~/main.css?url";
import { NavigationProgress } from "~studio/routing/ui/NavigationProgress";
import type { StudioDemoActivation } from "~web/studio-demo/type/StudioDemoActivation";

export const Route = createDocumentRootRouteFn<StudioDemoActivation>({
	favicon: "media/favicon.png",
	failureStylesheetUrl: stylesheetUrl,
	navigationProgress: <NavigationProgress scope="document" />,
});
