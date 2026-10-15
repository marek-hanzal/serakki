import { Link } from "@tanstack/react-router";
import { DesktopRegistration } from "./DesktopRegistration";
import { MobileRegistration } from "./MobileRegistration";
import type { ReactNode } from "react";
import { useDesktopViewport } from "~/ui/ui/useDesktopViewport";

/** This public document uses finite registration requests without mounting the launcher or product runtime. */
export function Registration({ form }: { readonly form?: ReactNode }) {
	const desktop = useDesktopViewport();
	return (
		<div data-ui="Registration">
			<header className="registration-header">
				<Link
					className="registration-brand"
					to="/"
				>
					Serakki<span>✦</span>
				</Link>
				<Link
					className="registration-back"
					to="/"
				>
					Back to the world ↗
				</Link>
			</header>
			<main>
				{desktop ? <DesktopRegistration form={form} /> : <MobileRegistration form={form} />}
			</main>
			<footer className="registration-footer">
				<p>A world of possibilities. A little place for you.</p>
				<nav>
					<Link to="/legal/terms">Terms of Service</Link>
					<Link to="/legal/license">License</Link>
					<Link to="/legal/privacy">Privacy Policy</Link>
				</nav>
				<span>Made by Marek Hanzal.</span>
			</footer>
		</div>
	);
}
