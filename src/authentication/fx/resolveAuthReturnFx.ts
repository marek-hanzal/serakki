import { Effect } from "effect";
import type { RegisteredRouter } from "@tanstack/react-router";

const readSecureReturnFn = (
	value: string | undefined,
	origins: readonly string[],
	fallback: string,
):
	| {
			readonly href: string;
			readonly origin: string;
			readonly pathname: string;
	  }
	| undefined => {
	if (value === undefined || value.startsWith("//")) return undefined;
	try {
		const url = new URL(value, value.startsWith("/") ? fallback : undefined);
		return origins.includes(url.origin) && !url.username && !url.password
			? {
					href: url.href,
					origin: url.origin,
					pathname: url.pathname,
				}
			: undefined;
	} catch {
		return undefined;
	}
};

/** Security admits the origin; the request router recognizes entry loops without rewriting the admitted URL. */
export const resolveAuthReturnFx = Effect.fn("resolveAuthReturnFx")(
	({
		router,
		value,
		origins,
		fallback,
		allowWelcome = false,
	}: {
		readonly router: RegisteredRouter;
		readonly value: string | undefined;
		readonly origins: readonly string[];
		readonly fallback: string;
		/** Reauthentication may resume unfinished Welcome; its Continue destination must never loop there. */
		readonly allowWelcome?: boolean;
	}): Effect.Effect<string> =>
		Effect.sync(() => {
			const secure = readSecureReturnFn(value, origins, fallback);
			if (secure === undefined) return fallback;
			// Entry loops belong to the fallback application origin; another trusted host may use the same identity.
			if (secure.origin !== new URL(fallback).origin) return secure.href;
			// Native history decoding recognizes encoded account paths; the admitted href stays untouched.
			const location = router.parseLocation({
				href: secure.href,
				pathname: secure.pathname,
				search: "",
				hash: "",
				state: {
					__TSR_index: 0,
				},
			});
			const matches = router.matchRoutes(location.pathname, {});
			const entry =
				matches.every((match) => !match._notFound) &&
				matches.some(
					(match) =>
						match.routeId === router.routesById["/login"].id ||
						match.routeId === router.routesById["/register"].id ||
						(!allowWelcome && match.routeId === router.routesById["/my/welcome"].id),
				);
			return entry ? fallback : secure.href;
		}),
);
