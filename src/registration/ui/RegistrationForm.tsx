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
			className="registration-form"
			data-ui="RegistrationForm"
			onSubmit={(event) => void submitFn(event)}
		>
			<h2>
				Make yourself
				<br />
				<em>at home.</em>
			</h2>
			<p className="registration-form-intro">
				Start with your email. We’ll send you a link to confirm it.
			</p>
			<label
				className="registration-email-label"
				htmlFor={`${id}-email`}
			>
				Your email
			</label>
			<input
				id={`${id}-email`}
				className="registration-email"
				name="email"
				type="email"
				placeholder="you@example.com"
				autoComplete="email"
				autoCapitalize="none"
				spellCheck={false}
				required
				disabled={pending}
			/>
			<p className="registration-email-note">Just a link. No password to remember.</p>
			<label className="registration-acceptance">
				<input
					name="terms"
					type="checkbox"
					required
					disabled={pending}
				/>
				<span>
					I agree to the{" "}
					<Link
						to="/legal/terms"
						target="_blank"
						rel="noreferrer"
					>
						Terms of Service ({version})
					</Link>{" "}
					and{" "}
					<Link
						to="/legal/license"
						target="_blank"
						rel="noreferrer"
					>
						application license
					</Link>
					.
				</span>
			</label>
			<p className="registration-privacy">
				Read how we handle your data in our{" "}
				<Link
					to="/legal/privacy"
					target="_blank"
					rel="noreferrer"
				>
					Privacy Policy
				</Link>
				.
			</p>
			<button
				className="registration-submit"
				type="submit"
				disabled={pending}
			>
				Create my account
				<ArrowUpRight />
			</button>
			<p className="registration-license-note">
				Already have an account?{" "}
				<Link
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
