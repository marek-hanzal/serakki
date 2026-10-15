import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { Registration } from "../registration/ui/Registration";
import { RegistrationForm } from "../registration/ui/RegistrationForm";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";
import stylesheetUrl from "../registration/style/registration.css?url";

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
	component: RegistrationPage,
});

function RegistrationPage() {
	const search = Route.useSearch();
	const hydrated = useHydrated();
	// Completion belongs to the actual browser URL, after the neutral static form hydrates.
	const formSearch = hydrated ? search : {};
	return (
		<Registration
			form={
				<RegistrationForm
					key={JSON.stringify(formSearch)}
					search={formSearch}
				/>
			}
		/>
	);
}
