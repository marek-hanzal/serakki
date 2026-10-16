import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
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
					<em className="text-accent-paper not-italic">Making room.</em>
				</>
			}
			actions={
				<>
					<button
						className={accountControlClassName.primary}
						type="button"
						disabled
					>
						Finishing account setup
						<span className="text-[23px] leading-none font-normal text-accent">✦</span>
					</button>
					<Link
						className={accountControlClassName.secondary}
						to="/"
					>
						Back to Serakki
					</Link>
				</>
			}
		>
			<p className="m-0">Confirming your email and preparing your account.</p>
			<p className="m-0">You’ll continue automatically when it’s ready.</p>
		</AccountNotice>
	);
}
