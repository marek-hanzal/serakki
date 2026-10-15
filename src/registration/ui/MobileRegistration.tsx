import type { ReactNode } from "react";
import { companion, portal } from "virtual:registration-artwork";
import { RegistrationForm } from "./RegistrationForm";

export function MobileRegistration({ form }: { readonly form?: ReactNode }) {
	return (
		<section
			className="registration-mobile"
			data-ui="MobileRegistration"
		>
			<div className="registration-mobile-invitation">
				<p className="registration-eyebrow">A WORLD OF POSSIBILITIES</p>
				<h1>
					Your next <em>what if?</em>
				</h1>
				<div className="registration-mobile-scene">
					<img
						className="registration-portal"
						src={portal}
						width="1254"
						height="1254"
						decoding="async"
						alt=""
					/>
					<img
						className="registration-companion"
						src={companion}
						width="1254"
						height="1254"
						decoding="async"
						alt=""
					/>
					<span className="registration-spark">✦</span>
				</div>
			</div>
			<div className="registration-mobile-panel">{form ?? <RegistrationForm />}</div>
		</section>
	);
}
