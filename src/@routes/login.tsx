import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";
import stylesheetUrl from "~/registration/style/registration.css?url";

export const Route = createFileRoute("/login")({
	validateSearch: HostedAccountRouteDefinitions.login.validateSearch,
	head: () => ({
		meta: [
			{
				title: "Sign in — Serakki",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	component: lazy(() =>
		import("~/authentication/ui/LoginPage").then((module) => ({
			default: module.LoginPage,
		})),
	),
});
