import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/register/setup-failed")({
	head: () => ({
		meta: [
			{
				title: "Finish setting up your account — Serakki",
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
					Your email is in.
					<br />
					<em>One step left.</em>
				</>
			}
			actions={
				<>
					<Link
						className="registration-submit"
						to="/register/finish"
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Finish account setup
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
				We couldn’t finish setting up your account. Your confirmation email does not need to
				be sent again.
			</p>
			<p>Try finishing setup once more.</p>
		</AccountNotice>
	);
}
