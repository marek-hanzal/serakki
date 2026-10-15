import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";
import stylesheetUrl from "~/registration/style/registration.css?url";

export const Route = createFileRoute("/register")({
	validateSearch: HostedAccountRouteDefinitions.register.validateSearch,
	head: () => ({
		meta: [
			{
				title: "Create your account — Serakki",
			},
			{
				name: "description",
				content: "Create your free Serakki account. Your next what if starts here.",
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
		import("~/registration/ui/RegistrationPage").then((module) => ({
			default: module.RegistrationPage,
		})),
	),
});
