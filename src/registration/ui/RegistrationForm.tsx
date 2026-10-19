import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { ArrowUpRight } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useRegistrationController } from "./useRegistrationController";
import { Link } from "@tanstack/react-router";

export interface RegistrationFormProps extends useRegistrationController.Props {
	readonly title?: ReactNode;
}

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
				{props.title ?? (
					<>
						Make yourself
						<br />
						<em className="text-accent-paper not-italic">at home.</em>
					</>
				)}
			</h2>
			<label
				className={`${accountControlClassName.emailLabel} mt-7`}
				htmlFor={`${id}-email`}
			>
				Your email
			</label>
			<input
				id={`${id}-email`}
				className={accountControlClassName.email}
				name="email"
				defaultValue={props.search?.email}
				type="email"
				placeholder="you@example.com"
				autoComplete="email"
				autoCapitalize="none"
				spellCheck={false}
				required
				disabled={pending}
			/>
			<label className="mt-6 flex cursor-pointer items-start gap-2.5 text-[17px] leading-[1.5] max-[1280px]:mt-[21px]">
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
						Terms of Service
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
				<Link
					className={accountControlClassName.link}
					to="/legal/privacy"
					target="_blank"
					rel="noreferrer"
				>
					Privacy Policy
				</Link>
			</p>
			<button
				data-action="create account"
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
			</p>
		</form>
	);
}
