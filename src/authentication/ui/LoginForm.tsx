import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { ArrowUpRight } from "lucide-react";
import { useId } from "react";
import { useLoginController } from "./useLoginController";
import { Link } from "@tanstack/react-router";

export function LoginForm(props: useLoginController.Props) {
	const id = useId();
	const { pending, submitFn } = useLoginController(props);
	return (
		<form
			className={accountControlClassName.form}
			data-ui="LoginForm"
			onSubmit={(event) => void submitFn(event)}
		>
			<h2 className={accountControlClassName.heading}>
				Welcome <em className="text-accent-paper not-italic">back.</em>
			</h2>
			<p className={accountControlClassName.intro}>
				Sign in with a link sent to your email. No password to remember.
			</p>
			<label
				className={accountControlClassName.emailLabel}
				htmlFor={`${id}-email`}
			>
				Your email
			</label>
			<input
				className={accountControlClassName.email}
				id={`${id}-email`}
				type="email"
				name="email"
				autoComplete="email"
				required
				disabled={pending}
			/>
			<button
				className={`mt-6 ${accountControlClassName.primary}`}
				type="submit"
				disabled={pending}
			>
				Send sign-in link
				<ArrowUpRight className={accountControlClassName.actionIcon} />
			</button>
			<p className={accountControlClassName.licenseNote}>
				New to Serakki?{" "}
				<Link
					className={accountControlClassName.link}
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
