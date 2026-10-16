import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { version } from "../../../TERMS.md?legal";
import { ArrowUpRight } from "lucide-react";
import { useId } from "react";
import { useRegistrationController } from "./useRegistrationController";
import { Link } from "@tanstack/react-router";

export interface RegistrationFormProps extends useRegistrationController.Props {}

export function RegistrationForm(props: RegistrationFormProps) {
	const id = useId();
	const { pending, submitFn } = useRegistrationController(props);
	return (
		<form
			className={accountControlClassName.form}
			data-ui="RegistrationForm"
			onSubmit={(event) => void submitFn(event)}
		>
			<h2 className={accountControlClassName.heading}>
				Make yourself
				<br />
				<em className="text-accent-paper not-italic">at home.</em>
			</h2>
			<p className={accountControlClassName.intro}>
				Start with your email. We’ll send you a link to confirm it.
			</p>
			<label
				className={accountControlClassName.emailLabel}
				htmlFor={`${id}-email`}
			>
				Your email
			</label>
			<input
				id={`${id}-email`}
				className={accountControlClassName.email}
				name="email"
				type="email"
				placeholder="you@example.com"
				autoComplete="email"
				autoCapitalize="none"
				spellCheck={false}
				required
				disabled={pending}
			/>
			<p className="mt-[9px] mb-0 text-[11px] text-muted-paper">
				Just a link. No password to remember.
			</p>
			<label className="mt-6 flex cursor-pointer items-start gap-2.5 text-xs leading-[1.65] max-[1280px]:mt-[21px]">
				<input
					className="mt-0.5 size-[17px] shrink-0 accent-accent-paper"
					name="terms"
					type="checkbox"
					required
					disabled={pending}
				/>
				<span>
					I agree to the{" "}
					<Link
						className={accountControlClassName.link}
						to="/legal/terms"
						target="_blank"
						rel="noreferrer"
					>
						Terms of Service ({version})
					</Link>{" "}
					and{" "}
					<Link
						className={accountControlClassName.link}
						to="/legal/license"
						target="_blank"
						rel="noreferrer"
					>
						application license
					</Link>
					.
				</span>
			</label>
			<p className="mt-2.5 mr-0 mb-[23px] ml-[27px] text-sm leading-[1.6] text-ink">
				Read how we handle your data in our{" "}
				<Link
					className={accountControlClassName.link}
					to="/legal/privacy"
					target="_blank"
					rel="noreferrer"
				>
					Privacy Policy
				</Link>
				.
			</p>
			<button
				className={accountControlClassName.primary}
				type="submit"
				disabled={pending}
			>
				Create my account
				<ArrowUpRight className={accountControlClassName.actionIcon} />
			</button>
			<p className={accountControlClassName.licenseNote}>
				Already have an account?{" "}
				<Link
					className={accountControlClassName.link}
					to="/login"
					search={{
						return: props.search?.return,
					}}
				>
					Sign in
				</Link>
				.
				<br />
				Your account is free. Games and Studio have their own licenses.
			</p>
		</form>
	);
}
