import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { Effect, Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { GameSearchSchema } from "~/cloud-game/schema/GameSearchSchema";

export const Route = createFileRoute("/my/game/$packageId")({
	codeSplitGroupings: [],
	validateSearch: GameSearchSchema,
	beforeLoad: ({ context, abortController }) =>
		Effect.runPromise(context.cloudPreferencesFx, {
			signal: abortController.signal,
		}),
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
	component: lazyRouteComponent(
		createClientOnlyFn(() => import("~/cloud-game/ui/HostedGameApp")),
		"HostedGameApp",
	),
});
