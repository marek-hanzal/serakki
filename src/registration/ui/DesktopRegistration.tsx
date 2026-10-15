import type { ReactNode } from "react";
import { companion, kit, lantern, portal } from "virtual:registration-artwork";
import { RegistrationForm } from "./RegistrationForm";

export function DesktopRegistration({ form }: { readonly form?: ReactNode }) {
	return (
		<section
			className="registration-desktop"
			data-ui="DesktopRegistration"
		>
			<div className="registration-desktop-world">
				<p className="registration-eyebrow">A LITTLE CURIOSITY GOES A LONG WAY</p>
				<h1>
					Your next
					<br />
					<em>what if?</em>
				</h1>
				<div className="registration-desktop-scene">
					<img
						className="registration-portal"
						src={portal}
						width="1254"
						height="1254"
						decoding="async"
						alt=""
					/>
					<img
						className="registration-kit"
						src={kit}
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
					<span className="registration-spark registration-spark-one">✦</span>
					<span className="registration-spark registration-spark-two">✧</span>
				</div>
				<p className="registration-world-note">
					A curious world. Unexpected discoveries.
					<br />
					And a place to make yourself at home.
				</p>
			</div>
			<div className="registration-desktop-panel">
				<img
					className="registration-lantern"
					src={lantern}
					width="1254"
					height="1254"
					decoding="async"
					alt=""
				/>
				{form ?? <RegistrationForm />}
			</div>
		</section>
	);
}
