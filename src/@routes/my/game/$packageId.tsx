import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Result } from "effect";
import { lazy } from "react";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

export const Route = createFileRoute("/my/game/$packageId")({
	params: {
		parse: ({ packageId }) => ({
			packageId: Result.getOrThrowWith(
				decodeRouteIdFn(packageId),
				(message) => new Error(message),
			),
		}),
		stringify: ({ packageId }) => ({
			packageId: encodeRouteIdFn(packageId),
		}),
	},
	component: lazy(
		createClientOnlyFn(() =>
			import("~/cloud-game/ui/HostedGameApp").then((module) => ({
				default: module.HostedGameApp,
			})),
		),
	),
});
