import { physical, route } from "@tanstack/virtual-file-routes";

// Studio's own project routes mount at their Studio IDs (`/_app/studio/$projectId/...`), so neither route
// generator rewrites them. The entry redirect and the `/studio` host stay Web-owned.
// Both apps need identical router-generator options and versions, or IDs drift and Web rewrites them.
const studioRoutes = "../../../../@studio/src/@routes/_app/studio";

/** @public The route generator loads this subtree; nothing imports it. */
export default [
	route("/studio-demo", "studio-demo.tsx"),
	route("/studio", "studio.tsx", [
		route("/$projectId", `${studioRoutes}/$projectId.tsx`, [
			physical("", `${studioRoutes}/$projectId`),
		]),
	]),
];
