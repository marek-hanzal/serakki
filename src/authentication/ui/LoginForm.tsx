import { accountControlClassName } from "~/registration/constant/accountControlClassName";
import { ArrowUpRight } from "lucide-react";
import { useId } from "react";
import { useLoginController } from "~/authentication/ui/useLoginController";
import { Link, useHydrated } from "@tanstack/react-router";
export function LoginForm(props: useLoginController.Props) {
	const id = useId();
	const hydrated = useHydrated();
	const { pending, submitFn, readNavigationAdmittedFn } = useLoginController(props);
	return (
		<form
			className={accountControlClassName.form}
			data-ui="LoginForm"
			method="post"
			onSubmit={(event) => void submitFn(event)}
		>
			<h2 className={accountControlClassName.heading}>
				Welcome back.
				<br />
				<em className="text-accent-paper not-italic">Come on in.</em>
			</h2>
			<label
				className={`${accountControlClassName.emailLabel} mt-7`}
				htmlFor={`${id}-email`}
			>
				Your email
			</label>
			<input
				className={accountControlClassName.email}
				id={`${id}-email`}
				type="email"
				name="email"
				placeholder="you@example.com"
				autoComplete="email"
				required
				disabled={!hydrated || pending}
			/>
			<button
				data-action="send sign-in code"
				className={`mt-6 ${accountControlClassName.primary}`}
				type="submit"
				disabled={!hydrated || pending}
			>
				Send sign-in code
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
					onClick={(event) => {
						if (!readNavigationAdmittedFn()) event.preventDefault();
					}}
				>
					Create your free account
				</Link>
				.
			</p>
		</form>
	);
}
