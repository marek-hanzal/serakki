import { getRouteApi, Link } from "@tanstack/react-router";
import { AccountNotice } from "./AccountNotice";
import { useRegistrationFinishController } from "./useRegistrationFinishController";

export function RegistrationFinish() {
	const search = getRouteApi("/register").useSearch();
	useRegistrationFinishController({
		search,
	});
	return (
		<AccountNotice
			title={
				<>
					Almost there.
					<br />
					<em>Making room.</em>
				</>
			}
			actions={
				<>
					<button
						className="registration-submit"
						type="button"
						disabled
					>
						Finishing account setup<span>✦</span>
					</button>
					<Link
						className="account-secondary"
						to="/"
					>
						Back to Serakki
					</Link>
				</>
			}
		>
			<p>Confirming your email and preparing your account.</p>
			<p>You’ll continue automatically when it’s ready.</p>
		</AccountNotice>
	);
}
