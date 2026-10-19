import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";

const MyMiniClaim = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyMiniClaim").then((module) => ({
			default: module.MyMiniClaim,
		})),
	),
);

export const Route = createFileRoute("/my/mini/claim")({
	head: () => ({
		meta: [
			{
				title: "Claim — Serakki Mini",
			},
		],
	}),
	component: createClientOnlyFn(() => <MyMiniClaim />),
});
