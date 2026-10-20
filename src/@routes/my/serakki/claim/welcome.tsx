import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { serakkiRouteAdmission } from "~/my/route/serakkiRouteAdmission";

const MyGameWelcome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyGameWelcome").then((module) => ({
			default: module.MyGameWelcome,
		})),
	),
);

export const Route = createFileRoute("/my/serakki/claim/welcome")({
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Welcome — Serakki",
			},
		],
	}),
	beforeLoad: serakkiRouteAdmission.beforeLoad,
	component: createClientOnlyFn(() => <MyGameWelcome edition="serakki" />),
});
