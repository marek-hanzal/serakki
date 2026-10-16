import { getRouteApi, useHydrated } from "@tanstack/react-router";
import { LoginForm } from "./LoginForm";

export function LoginPage() {
	const search = getRouteApi("/login").useSearch();
	const hydrated = useHydrated();
	// Prerendered links are neutral; update their destination after hydration without remounting the form.
	return <LoginForm search={hydrated ? search : {}} />;
}
