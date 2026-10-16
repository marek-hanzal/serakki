import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import { Registration } from "~/registration/ui/Registration";
import stylesheetUrl from "~/registration/style/registration.css?url";

export const Route = createFileRoute("/login")({
	validateSearch: LoginSearchSchema,
	beforeLoad: ({ location, search }) => {
		if (Object.hasOwn(location.search, "error"))
			throw redirect({
				to: "/login/link-expired",
				search: {
					return: search.return,
				},
				replace: true,
				headers: {
					"Cache-Control": "no-store",
					"Referrer-Policy": "no-referrer",
				},
			});
	},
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
	component: () => <Registration form={<Outlet />} />,
});
