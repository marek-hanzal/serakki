import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { Effect, Exit, Result } from "effect";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { GameSearchSchema } from "~/cloud-game/schema/GameSearchSchema";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { readHttpEntitlementsFx } from "~/entitlement/fx/readHttpEntitlementsFx";
import { MyProductAccessFailure } from "~/my/ui/MyProductAccessFailure";

export const Route = createFileRoute("/my/game/$packageId")({
	codeSplitGroupings: [],
	validateSearch: GameSearchSchema,
	beforeLoad: async ({ context, abortController, params: { packageId } }) => {
		const exit = await Effect.runPromiseExit(
			readHttpEntitlementsFx(context.cloudAuth.fetchFn),
			{
				signal: abortController.signal,
			},
		);
		if (Exit.isFailure(exit)) throw exit.cause;
		const features = new Set(exit.value.map(({ feature }) => feature));
		const mini = packageId === "serakki-mini";
		if (!features.has(mini ? "mini" : "serakki"))
			throw redirect({
				to: mini ? "/my/mini/claim" : "/my/serakki/claim",
				replace: true,
			});
		// Only these base packs have a fixed content grant; other source/content admission stays on the backend.
		if (
			(mini || packageId === "serakki") &&
			!features.has(mini ? "serapack-mini" : "serapack-serakki")
		)
			throw new EntitlementError({
				reason: "forbidden",
			});
		await Effect.runPromise(context.cloudPreferencesFx, {
			signal: abortController.signal,
		});
	},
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
	errorComponent: MyProductAccessFailure,
});
