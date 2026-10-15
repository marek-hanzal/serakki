import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { Registration } from "../registration/ui/Registration";
import { LoginForm } from "../login/ui/LoginForm";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";
import stylesheetUrl from "../registration/style/registration.css?url";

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
	component: LoginPage,
});

function LoginPage() {
	const search = Route.useSearch();
	const hydrated = useHydrated();
	// Static account HTML is neutral; query-specific form state starts after its hydration.
	const formSearch = hydrated ? search : {};
	return (
		<Registration
			form={
				<LoginForm
					key={JSON.stringify(formSearch)}
					search={formSearch}
				/>
			}
		/>
	);
}
