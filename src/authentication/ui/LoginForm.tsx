import { ArrowUpRight } from "lucide-react";
import { useId } from "react";
import { useLoginController } from "./useLoginController";
import { Link } from "@tanstack/react-router";

export function LoginForm(props: useLoginController.Props) {
	const id = useId();
	const { pending, submitFn } = useLoginController(props);
	return (
		<form
			className="registration-form"
			data-ui="LoginForm"
			onSubmit={(event) => void submitFn(event)}
		>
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
				disabled={pending}
			/>
			<button
				className="registration-submit"
				type="submit"
				disabled={pending}
			>
				Send sign-in link
				<ArrowUpRight />
			</button>
			<p className="registration-license-note">
				New to Serakki?{" "}
				<Link
					to="/register"
					search={{
						return: props.search?.return,
					}}
				>
					Create your free account
				</Link>
				.
			</p>
		</form>
	);
}
