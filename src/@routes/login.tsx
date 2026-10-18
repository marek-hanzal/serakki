import { createFileRoute, Outlet } from "@tanstack/react-router";
import { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import { Registration } from "~/registration/ui/Registration";
import stylesheetUrl from "~/registration/style/registration.css?url";

export const Route = createFileRoute("/login")({
	validateSearch: LoginSearchSchema,
	head: () => ({
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	component: () => <Registration form={<Outlet />} />,
});
