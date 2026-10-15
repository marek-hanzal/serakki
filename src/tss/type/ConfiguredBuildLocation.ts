import type {
	AnyRouter,
	BuildLocationFn,
	NavigateOptions,
	ParsedLocation,
	ToOptions,
} from "@tanstack/react-router";
import type { RoutePaths } from "@tanstack/router-core";

/** Native location construction bound to its actual router rather than the unrelated global Register. */
export type ConfiguredBuildLocation<TRouter extends AnyRouter> = <
	TTo extends string | undefined,
	TFrom extends RoutePaths<TRouter["routeTree"]> | string = string,
	TMaskFrom extends RoutePaths<TRouter["routeTree"]> | string = TFrom,
	TMaskTo extends string = "",
>(
	options: ToOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> &
		Pick<NavigateOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>, "href"> &
		Pick<
			Parameters<BuildLocationFn>[0],
			"leaveParams" | "_includeValidateSearch" | "_isNavigate"
		>,
) => ParsedLocation;
