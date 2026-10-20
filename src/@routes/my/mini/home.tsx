import { Effect, Exit, Option } from "effect";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { miniRouteAdmissionFx } from "~/my/fx/miniRouteAdmissionFx";
import { MyCheckoutSearchSchema } from "~/my/schema/MyCheckoutSearchSchema";
import { reconcileMyCheckoutReturnFx } from "~/my/fx/reconcileMyCheckoutReturnFx";

const MyMiniHome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyMiniHome").then((module) => ({
			default: module.MyMiniHome,
		})),
	),
);

export const Route = createFileRoute("/my/mini/home")({
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Home — Serakki Mini",
			},
		],
	}),
	validateSearch: MyCheckoutSearchSchema,
	beforeLoad: (input) =>
		createClientOnlyFn(async () => {
			const exit = await input.context.rendererRuntime.runPromiseExit(
				reconcileMyCheckoutReturnFx(input.search.checkout).pipe(
					Effect.andThen(miniRouteAdmissionFx),
				),
				{
					signal: input.abortController.signal,
				},
			);
			if (Exit.isFailure(exit)) throw exit.cause;
			if (Option.isNone(exit.value))
				throw redirect({
					to: "/my/mini/claim",
					replace: true,
				});
			return exit.value.value;
		})(),
	component: createClientOnlyFn(() => (
		<MyMiniHome
			hasSerakki={Route.useRouteContext().entitlements.some(
				({ feature }) => feature === "serakki",
			)}
			hasDesktopAccess={Route.useRouteContext().entitlements.some(
				({ feature }) => feature === "desktop-mini",
			)}
		/>
	)),
});
