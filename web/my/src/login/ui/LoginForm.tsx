import { useId } from "react";
import { match } from "ts-pattern";
import { useLoginController } from "./useLoginController";
import { Link } from "@tanstack/react-router";

export function LoginForm(props: useLoginController.Props) {
	const id = useId();
	const { state, submitFn } = useLoginController(props);
	return (
		<form
			className="registration-form"
			data-ui="LoginForm"
			onSubmit={(event) => void submitFn(event)}
		>
			<p className="registration-form-eyebrow">YOUR SERAKKI ACCOUNT</p>
			<h2>
				Welcome <em>back.</em>
			</h2>
			<p className="registration-form-intro">
				Sign in with a link sent to your email. No password to remember.
			</p>
			<label
				className="registration-email-label"
				htmlFor={`${id}-email`}
			>
				Your email
			</label>
			<input
				className="registration-email"
				id={`${id}-email`}
				type="email"
				name="email"
				autoComplete="email"
				required
				disabled={state.type === "sending"}
			/>
			<button
				className="registration-submit"
				type="submit"
				disabled={state.type === "sending"}
			>
				{match(state.type)
					.with("form", () => "Send sign-in link")
					.with("sending", () => "Sending your link…")
					.with("sent", () => "Send another link")
					.exhaustive()}
				<span>↗</span>
			</button>
			{state.type === "form" && state.error && (
				<p
					className="registration-error"
					data-ui="LoginError"
				>
					{state.error}
				</p>
			)}
			{state.type === "sent" && (
				<p
					className="registration-message"
					data-ui="LoginSent"
				>
					If an account exists for {state.email}, a sign-in link is on its way. Open it
					within 15 minutes in this browser.
				</p>
			)}
			<p className="registration-license-note">
				New to Serakki? <Link to="/register/">Create your free account</Link>.
			</p>
		</form>
	);
}
