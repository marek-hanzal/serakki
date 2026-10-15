import { useId, useState } from "react";

export function RegistrationForm() {
	const id = useId();
	const [unavailable, setUnavailable] = useState(false);
	return (
		<form
			className="registration-form"
			data-ui="RegistrationForm"
			onSubmit={(event) => {
				event.preventDefault();
				// Auth is a separate implementation step; never simulate an account or sent email.
				setUnavailable(true);
			}}
			onChange={() => setUnavailable(false)}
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
			/>
			<p className="registration-email-note">Just a link. No password to remember.</p>
			<label className="registration-acceptance">
				<input
					name="terms"
					type="checkbox"
					required
				/>
				<span>
					I agree to the{" "}
					<a
						href="https://serakki.dev/terms/"
						target="_blank"
						rel="noreferrer"
					>
						Terms of Service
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
			>
				Create my account<span>↗</span>
			</button>
			{unavailable && (
				<p
					className="registration-error"
					data-ui="RegistrationUnavailable"
				>
					Account creation is currently unavailable. Please try again later.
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
