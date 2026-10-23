import { Effect, Exit, Option } from "effect";
import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { readProductRouteAdmissionFx } from "~/my/fx/readProductRouteAdmissionFx";
import { MyCheckoutSearchSchema } from "~/my/schema/MyCheckoutSearchSchema";
import { reconcileMyCheckoutReturnFx } from "~/my/fx/reconcileMyCheckoutReturnFx";

export const Route = createFileRoute("/my/mini/home")({
	codeSplitGroupings: [],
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
					Effect.andThen(
						readProductRouteAdmissionFx("mini", input.context.cloudAuth.fetchFn),
					),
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
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MyMiniHome } = await import("~/my/ui/MyMiniHome");
			return {
				default: () => {
					const { entitlements } = Route.useRouteContext();
					return (
						<MyMiniHome
							hasSerakki={entitlements.some(({ feature }) => feature === "serakki")}
							hasDesktopAccess={entitlements.some(
								({ feature }) => feature === "desktop-mini",
							)}
						/>
					);
				},
			};
		}),
	),
});
