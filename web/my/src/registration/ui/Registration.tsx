import { DesktopRegistration } from "./DesktopRegistration";
import { MobileRegistration } from "./MobileRegistration";
import { useSyncExternalStore, type ReactNode } from "react";

const desktopMediaQuery = "(min-width: 1280px)";
const subscribeViewportFn = (notifyFn: () => void) => {
	const query = window.matchMedia(desktopMediaQuery);
	query.addEventListener("change", notifyFn);
	return () => query.removeEventListener("change", notifyFn);
};

/** This public document uses finite registration requests without mounting the launcher or product runtime. */
export function Registration({ form }: { readonly form?: ReactNode }) {
	const desktop = useSyncExternalStore(
		subscribeViewportFn,
		() => window.matchMedia(desktopMediaQuery).matches,
	);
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
