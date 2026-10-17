import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import { Registration } from "~/registration/ui/Registration";
import stylesheetUrl from "~/registration/style/registration.css?url";
import { readAccountEntryErrorRedirectFn } from "~/authentication/fn/readAccountEntryErrorRedirectFn";

export const Route = createFileRoute("/login")({
	validateSearch: LoginSearchSchema,
	beforeLoad: ({ location, search }) => {
		const failedEntry = readAccountEntryErrorRedirectFn(
			"/login",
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
