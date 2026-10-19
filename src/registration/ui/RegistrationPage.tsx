import { getRouteApi, useHydrated } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { RegistrationForm } from "./RegistrationForm";

export function RegistrationPage({ title }: { readonly title?: ReactNode }) {
	const search = getRouteApi("/register").useSearch();
	const hydrated = useHydrated();
	// Static HTML stays account-neutral; hydrate return links and the email prefill without remounting drafts.
	return (
		<RegistrationForm
			title={title}
			search={hydrated ? search : {}}
		/>
	);
}
