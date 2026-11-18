import type { Router } from "@tanstack/react-router";
import type {} from "../../@game/contract/SerakkiElectronApi";
import type { routeTree as gameTree, FileRouteTypes as GameRoutes } from "../../@game/src/_route";
import type { routeTree as webTree, FileRouteTypes as WebRoutes } from "./routeTree.gen";

// Reused Studio owners can link to either registered route family in the web TypeScript program.
type SharedRoutes = {
	id: GameRoutes["id"] | WebRoutes["id"];
	to: GameRoutes["to"] | WebRoutes["to"];
	fullPaths: GameRoutes["fullPaths"] | WebRoutes["fullPaths"];
	fileRoutesById: GameRoutes["fileRoutesById"] & WebRoutes["fileRoutesById"];
	fileRoutesByTo: GameRoutes["fileRoutesByTo"] & WebRoutes["fileRoutesByTo"];
	fileRoutesByFullPath: GameRoutes["fileRoutesByFullPath"] & WebRoutes["fileRoutesByFullPath"];
};

type SiteRouteTree = Omit<typeof webTree, "types"> & {
	types: Omit<typeof webTree.types, "fileRouteTypes" | "children"> & {
		fileRouteTypes: SharedRoutes;
		children: typeof webTree.types.children & typeof gameTree.types.children;
	};
};

declare module "@tanstack/router-core" {
	interface Register {
		router: Router<SiteRouteTree, "never", false>;
	}
}
