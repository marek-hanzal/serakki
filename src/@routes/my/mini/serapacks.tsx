import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { miniRouteAdmission } from "~/my/route/miniRouteAdmission";

const MyMiniSerapacks = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyMiniSerapacks").then((module) => ({
			default: module.MyMiniSerapacks,
		})),
	),
);

export const Route = createFileRoute("/my/mini/serapacks")({
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Serapacks — Serakki Mini",
			},
		],
	}),
	beforeLoad: miniRouteAdmission.beforeLoad,
	component: createClientOnlyFn(() => (
		<MyMiniSerapacks
			hasSerakki={Route.useRouteContext().entitlements.some(
				({ feature }) => feature === "serakki",
			)}
		/>
	)),
});
