import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";
import { Registration } from "~/registration/ui/Registration";
import stylesheetUrl from "~/registration/style/registration.css?url";

export const Route = createFileRoute("/register")({
	validateSearch: RegistrationSearchSchema,
	beforeLoad: ({ location, search }) => {
		if (Object.hasOwn(location.search, "error"))
			throw redirect({
				to: "/register/link-expired",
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
	component: () => <Registration form={<Outlet />} />,
});
