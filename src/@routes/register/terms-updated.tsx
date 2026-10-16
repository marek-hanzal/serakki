import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/register/terms-updated")({
	head: () => ({
		meta: [
			{
				title: "Review the current terms — Serakki",
			},
		],
	}),
	component: Notice,
});
function Notice() {
	const search = Route.useSearch();
	const hydrated = useHydrated();
	return (
		<AccountNotice
			title={
				<>
					A small update.
					<br />
					<em>A fresh start.</em>
				</>
			}
			actions={
				<>
					<Link
						className="registration-submit"
						to="/register"
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Review the current terms
						<ArrowUpRight />
					</Link>
					<Link
						className="account-secondary"
						to="/"
					>
						Back to Serakki
					</Link>
				</>
			}
		>
			<p>The Terms of Service changed while this page was open.</p>
			<p>Read and accept the current version, then request your confirmation link again.</p>
		</AccountNotice>
	);
}
