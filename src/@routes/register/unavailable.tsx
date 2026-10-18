import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice, accountNoticeTitle } from "~/registration/ui/AccountNotice";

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
			title={accountNoticeTitle.unavailable}
			actions={
				<>
					<Link
						data-action="retry registration"
						className={accountControlClassName.primary}
						to="/register"
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Try again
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
				We couldn’t send your confirmation email. Please check the address and try again in
				a moment.
			</p>
		</AccountNotice>
	);
}
