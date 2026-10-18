import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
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
					<em className="text-accent-paper not-italic">One step left.</em>
				</>
			}
			actions={
				<>
					<Link
						data-action="finish account setup"
						className={accountControlClassName.primary}
						to="/my/welcome"
						preload={false}
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Finish account setup
						<ArrowUpRight className={accountControlClassName.actionIcon} />
					</Link>
					<Link
						data-action="return to serakki"
						className={accountControlClassName.secondary}
						to="/"
					>
						Back to Serakki
					</Link>
				</>
			}
		>
			<p className="m-0">
				We couldn’t finish setting up your account. Your confirmation email does not need to
				be sent again.
			</p>
			<p className="m-0">Try finishing setup once more.</p>
		</AccountNotice>
	);
}
