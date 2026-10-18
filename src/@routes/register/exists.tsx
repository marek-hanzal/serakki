import { ArrowUpRight } from "lucide-react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { AccountNotice } from "~/registration/ui/AccountNotice";

export const Route = createFileRoute("/register/exists")({
	head: () => ({
		meta: [
			{
				title: "Your email is already registered — Serakki",
			},
		],
	}),
	component: Notice,
});

function Notice() {
	const search = Route.useSearch();
	const hydrated = useHydrated();
	const destination = {
		return: hydrated ? search.return : undefined,
	};
	return (
		<AccountNotice
			title={
				<>
					You already
					<br />
					<em className="text-accent-paper not-italic">have a home.</em>
				</>
			}
			actions={
				<>
					<Link
						data-action="sign in"
						className={accountControlClassName.primary}
						to="/login"
						search={destination}
					>
						Sign in
						<ArrowUpRight className={accountControlClassName.actionIcon} />
					</Link>
					<Link
						data-action="register with another email"
						className={accountControlClassName.secondary}
						to="/register"
						search={destination}
					>
						Use a different email
					</Link>
				</>
			}
		>
			<p className="m-0">This email is already registered.</p>
			<p className="m-0">
				Sign in to your account, or use a different email to create a new one.
			</p>
		</AccountNotice>
	);
}
