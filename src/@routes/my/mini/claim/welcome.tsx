import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { miniRouteAdmission } from "~/my/route/miniRouteAdmission";

const MyMiniWelcome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyMiniWelcome").then((module) => ({
			default: module.MyMiniWelcome,
		})),
	),
);

export const Route = createFileRoute("/my/mini/claim/welcome")({
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Welcome — Serakki Mini",
			},
		],
	}),
	beforeLoad: miniRouteAdmission.beforeLoad,
	component: createClientOnlyFn(() => <MyMiniWelcome />),
});
