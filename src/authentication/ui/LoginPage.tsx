import { getRouteApi, useHydrated } from "@tanstack/react-router";
import { Registration } from "~/registration/ui/Registration";
import { LoginForm } from "~/authentication/ui/LoginForm";
export function LoginPage() {
	const search = getRouteApi("/login").useSearch();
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
