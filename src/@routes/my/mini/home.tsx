import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { miniRouteAdmission } from "~/my/route/miniRouteAdmission";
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
			await input.context.rendererRuntime.runPromise(
				reconcileMyCheckoutReturnFx(input.search.checkout),
				{
					signal: input.abortController.signal,
				},
			);
			return miniRouteAdmission.beforeLoad(input);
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
