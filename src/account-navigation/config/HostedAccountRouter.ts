import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
} from "@tanstack/react-router";
import { HostedAccountRouteDefinitions } from "./HostedAccountRouteDefinitions";
import type { ConfiguredBuildLocation } from "~/tss/type/ConfiguredBuildLocation";

const rootRoute = createRootRoute();

/** Finite account URLs need no My view, document, session, backend or global Router registration. */
const router = createRouter({
	history: createMemoryHistory({
		initialEntries: [
			"/",
		],
	}),
	trailingSlash: "never",
	routeTree: rootRoute.addChildren([
		createRoute({
			getParentRoute: () => rootRoute,
			path: "/my/dashboard",
		}),
		createRoute({
			getParentRoute: () => rootRoute,
			path: "/",
		}),
		createRoute({
			getParentRoute: () => rootRoute,
			...HostedAccountRouteDefinitions.login,
		}),
		createRoute({
			getParentRoute: () => rootRoute,
			...HostedAccountRouteDefinitions.register,
		}),
	]),
});

// biome-ignore lint/nursery/noUnsafeTypeAssertion: TanStack binds buildLocation to global Register and omits its implemented href input. Only that method's declaration changes; its exact configured instance and implementation remain identical.
export const HostedAccountRouter = router as Omit<typeof router, "buildLocation"> & {
	readonly buildLocation: ConfiguredBuildLocation<typeof router>;
};
