import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/register/link-expired")({
	head: () => ({
		meta: [
			{
				title: "Request a fresh confirmation — Serakki",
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
					Let’s get you
					<br />
					<em>a fresh link.</em>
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
						Request a new confirmation link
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
			<p>That confirmation link is invalid, has expired, or has already been used.</p>
			<p>Enter your email again and we’ll send a fresh confirmation link.</p>
		</AccountNotice>
	);
}
