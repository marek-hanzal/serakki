import { Effect } from "effect";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";

const readSecureReturnFn = (
	value: string | undefined,
	origins: readonly string[],
	fallback: string,
):
	| {
			readonly href: string;
			readonly origin: string;
	  }
	| undefined => {
	if (value === undefined || value.startsWith("//")) return undefined;
	try {
		const url = new URL(value, value.startsWith("/") ? fallback : undefined);
		return origins.includes(url.origin) && !url.username && !url.password
			? {
					href: url.href,
					origin: url.origin,
				}
			: undefined;
	} catch {
		return undefined;
	}
};

/** Security admits the origin; the account Router recognizes entry loops without rewriting another product's URL. */
export const resolveAuthReturnFx = Effect.fn("resolveAuthReturnFx")(
	({
		value,
		origins,
		fallback,
	}: {
		readonly value: string | undefined;
		readonly origins: readonly string[];
		readonly fallback: string;
	}): Effect.Effect<string> =>
		Effect.sync(() => {
			const secure = readSecureReturnFn(value, origins, fallback);
			if (secure === undefined) return fallback;
			// Account paths belong only to My; another product may use the same word as an exact identity.
			if (secure.origin !== new URL(fallback).origin) return secure.href;
			const location = HostedAccountRouter.buildLocation({
				href: secure.href,
			});
			const matches = HostedAccountRouter.matchRoutes(location);
			const entry =
				matches.every((match) => !match._notFound) &&
				matches.some(
					(match) =>
						match.routeId ===
							HostedAccountRouter.routesByPath[
								HostedAccountRouteDefinitions.login.path
							].id ||
						match.routeId ===
							HostedAccountRouter.routesByPath[
								HostedAccountRouteDefinitions.register.path
							].id,
				);
			return entry ? fallback : secure.href;
		}),
);
