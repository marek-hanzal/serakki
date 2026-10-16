import { getRouteApi, useHydrated } from "@tanstack/react-router";
import { RegistrationForm } from "./RegistrationForm";

export function RegistrationPage() {
	const search = getRouteApi("/register").useSearch();
	const hydrated = useHydrated();
	// Prerendered links are neutral; update their destination after hydration without remounting the form.
	return <RegistrationForm search={hydrated ? search : {}} />;
}
