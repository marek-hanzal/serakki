import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import stylesheetUrl from "~/registration/style/registration.css?url";

export const Route = createFileRoute("/login")({
	validateSearch: LoginSearchSchema,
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
