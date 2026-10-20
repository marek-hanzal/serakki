import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { miniRouteAdmission } from "~/my/route/miniRouteAdmission";

const MyGameWelcome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyGameWelcome").then((module) => ({
			default: module.MyGameWelcome,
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
	component: createClientOnlyFn(() => <MyGameWelcome edition="mini" />),
});
