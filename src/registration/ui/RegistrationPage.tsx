import { getRouteApi, useHydrated } from "@tanstack/react-router";
import { Registration } from "~/registration/ui/Registration";
import { RegistrationForm } from "~/registration/ui/RegistrationForm";
export function RegistrationPage() {
	const search = getRouteApi("/register").useSearch();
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
