import { useId } from "react";
import { match } from "ts-pattern";
import { useRegistrationController } from "./useRegistrationController";
import { Link } from "@tanstack/react-router";

export interface RegistrationFormProps extends useRegistrationController.Props {}

export function RegistrationForm(props: RegistrationFormProps) {
	const id = useId();
	const { state, termsVersion, submitFn, completeFn } = useRegistrationController(props);
	if (state.type === "complete")
		return (
			<div
				className="registration-form"
				data-ui="RegistrationComplete"
			>
				<p className="registration-form-eyebrow">YOUR SERAKKI ACCOUNT</p>
				<h2>
					You’re <em>in.</em>
				</h2>
				<p className="registration-form-intro">
					Your email {state.user.email} is confirmed and your account is ready.
				</p>
				<Link
					className="registration-submit"
					to="/"
				>
					Enter My Serakki<span>↗</span>
				</Link>
			</div>
		);
	if (state.type === "completing" || state.type === "retry")
		return (
			<div
				className="registration-form"
				data-ui="RegistrationCompletion"
			>
				<p className="registration-form-eyebrow">YOUR SERAKKI ACCOUNT</p>
				<h2>
					Almost <em>there.</em>
				</h2>
				<p className="registration-form-intro">
					{state.type === "completing"
						? "Confirming your email and setting up your account…"
						: "We couldn’t finish setting up your account. Please try again."}
				</p>
				{state.type === "retry" && (
					<button
						className="registration-submit"
						type="button"
						onClick={() => void completeFn()}
					>
						Finish account setup<span>↗</span>
					</button>
				)}
			</div>
		);
	return (
		<form
			className="registration-form"
			data-ui="RegistrationForm"
			onSubmit={(event) => void submitFn(event)}
		>
			<p className="registration-form-eyebrow">YOUR FREE SERAKKI ACCOUNT</p>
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
				disabled={state.type === "sending"}
			/>
			<p className="registration-email-note">Just a link. No password to remember.</p>
			<label className="registration-acceptance">
				<input
					name="terms"
					type="checkbox"
					required
					disabled={state.type === "sending"}
				/>
				<span>
					I agree to the{" "}
					<a
						href="https://serakki.dev/terms/"
						target="_blank"
						rel="noreferrer"
					>
						Terms of Service ({termsVersion})
					</a>{" "}
					and{" "}
					<a
						href="https://serakki.dev/license/"
						target="_blank"
						rel="noreferrer"
					>
						application license
					</a>
					.
				</span>
			</label>
			<p className="registration-privacy">
				Read how we handle your data in our{" "}
				<a
					href="https://serakki.dev/privacy/"
					target="_blank"
					rel="noreferrer"
				>
					Privacy Policy
				</a>
				.
			</p>
			<button
				className="registration-submit"
				type="submit"
				disabled={state.type === "sending"}
			>
				{match(state.type)
					.with("sending", () => "Sending your link…")
					.with("sent", () => "Send another link")
					.with("form", () => "Create my account")
					.exhaustive()}
				<span>↗</span>
			</button>
			{state.type === "sent" && (
				<p
					className="registration-message"
					data-ui="RegistrationSent"
				>
					Check your inbox at {state.email}. Open the link within 15 minutes to finish
					creating your account.
				</p>
			)}
			{state.type === "form" && state.error && (
				<p
					className="registration-error"
					data-ui="RegistrationError"
				>
					{state.error}
				</p>
			)}
			<p className="registration-license-note">
				Your account and Mini are free.
				<br />
				Other Serapacks and Studio have their own licenses.
			</p>
		</form>
	);
}
