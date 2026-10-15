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
				<a
					className="registration-brand"
					href="https://serakki.dev/"
				>
					Serakki<span>✦</span>
				</a>
				<a
					className="registration-back"
					href="https://serakki.dev/"
				>
					Back to the world ↗
				</a>
			</header>
			<main>
				{desktop ? <DesktopRegistration form={form} /> : <MobileRegistration form={form} />}
			</main>
			<footer className="registration-footer">
				<p>A world of possibilities. A little place for you.</p>
				<nav>
					<a href="https://serakki.dev/terms/">Terms of Service</a>
					<a href="https://serakki.dev/license/">License</a>
					<a href="https://serakki.dev/privacy/">Privacy Policy</a>
				</nav>
				<span>Made by Marek Hanzal.</span>
			</footer>
		</div>
	);
}
