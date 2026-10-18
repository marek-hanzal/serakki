import { createFileRoute, Outlet } from "@tanstack/react-router";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";
import { Registration } from "~/registration/ui/Registration";
import stylesheetUrl from "~/registration/style/registration.css?url";

export const Route = createFileRoute("/register")({
	validateSearch: RegistrationSearchSchema,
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
