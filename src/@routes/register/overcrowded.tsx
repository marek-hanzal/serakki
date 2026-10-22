import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { AccountNotice } from "~/registration/ui/AccountNotice";
import { accountControlClassName } from "~/registration/constant/accountControlClassName";

export const Route = createFileRoute("/register/overcrowded")({
	head: () => ({
		meta: [
			{
				title: "Well, this is crowded — Serakki",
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
					Well, this is
					<br />
					<em className="text-accent-paper not-italic">crowded.</em>
				</>
			}
			actions={
				<>
					<Link
						data-action="sign in"
						className={accountControlClassName.primary}
						to="/login"
						search={{
							return: hydrated ? search.return : undefined,
						}}
					>
						Already in? Sign in{" "}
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
			<p>All places are currently taken. The creatures got here first.</p>
			<p>Try again another time. We’ll open more places when there’s room.</p>
		</AccountNotice>
	);
}
