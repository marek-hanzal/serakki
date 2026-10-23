import { accountControlClassName } from "~/registration/constant/accountControlClassName";
import { ArrowUpRight } from "lucide-react";
import { useId, type ReactNode } from "react";
import { useRegistrationController } from "~/registration/ui/useRegistrationController";
import { Link, useHydrated } from "@tanstack/react-router";
import { RegistrationAvailability } from "./RegistrationAvailability";
export function RegistrationForm(props: RegistrationForm.Props) {
	const id = useId();
	const hydrated = useHydrated();
	const { pending, submitFn, readNavigationAdmittedFn } = useRegistrationController(props);
	return (
		<form
			className={accountControlClassName.form}
			data-ui="RegistrationForm"
			method="post"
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
			<RegistrationAvailability className="mt-3 text-muted-paper" />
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
				defaultValue={hydrated ? props.search?.email : undefined}
				type="email"
				placeholder="you@example.com"
				autoComplete="email"
				autoCapitalize="none"
				spellCheck={false}
				required
				disabled={!hydrated || pending}
			/>
			<label className="mt-6 flex cursor-pointer items-start gap-2.5 text-[17px] leading-[1.5] max-[1280px]:mt-[21px]">
				<input
					className="mt-0.5 size-[17px] shrink-0 accent-accent-paper"
					name="terms"
					type="checkbox"
					required
					disabled={!hydrated || pending}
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
					</Link>
					, the{" "}
					<Link
						className={accountControlClassName.link}
						to="/legal/license"
						target="_blank"
						rel="noreferrer"
					>
						application license
					</Link>{" "}
					and the{" "}
					<Link
						className={accountControlClassName.link}
						// @PLAYTEST Replace this phase-specific acceptance link for new registrations at Early Access.
						to="/legal/playtest"
						target="_blank"
						rel="noreferrer"
					>
						Playtest Terms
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
			<label className="mb-[23px] flex cursor-pointer items-start gap-2.5 text-[17px] leading-[1.5]">
				<input
					className="mt-0.5 size-[17px] shrink-0 accent-accent-paper"
					name="adult"
					type="checkbox"
					required
					disabled={!hydrated || pending}
				/>
				<span>I confirm that I am at least 18 years old.</span>
			</label>
			<button
				data-action="create account"
				className={accountControlClassName.primary}
				type="submit"
				disabled={!hydrated || pending}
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
					onClick={(event) => {
						if (!readNavigationAdmittedFn()) event.preventDefault();
					}}
				>
					Sign in
				</Link>
				.
			</p>
		</form>
	);
}

export namespace RegistrationForm {
	export interface Props extends useRegistrationController.Props {
		readonly title?: ReactNode;
	}
}
