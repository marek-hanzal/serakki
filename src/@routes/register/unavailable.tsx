import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/register/unavailable")({
	head: () => ({
		meta: [
			{
				title: "Try creating your account again — Serakki",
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
					Your link
					<br />
					<em>couldn’t be sent.</em>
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
						Try again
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
			<p>
				We couldn’t send your confirmation email. Please check the address and try again in
				a moment.
			</p>
		</AccountNotice>
	);
}
