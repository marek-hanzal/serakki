import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";
import { Registration } from "~/registration/ui/Registration";
import stylesheetUrl from "~/registration/style/registration.css?url";
import { readAccountEntryErrorRedirectFn } from "~/authentication/fn/readAccountEntryErrorRedirectFn";

export const Route = createFileRoute("/register")({
	validateSearch: RegistrationSearchSchema,
	beforeLoad: ({ location, search }) => {
		const failedEntry = readAccountEntryErrorRedirectFn(
			"/register",
			location.search,
			search.return,
		);
		if (failedEntry) throw redirect(failedEntry);
	},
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
