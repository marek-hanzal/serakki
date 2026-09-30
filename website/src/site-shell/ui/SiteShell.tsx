import type { ReactNode } from "react";

export function SiteShell({ children }: { readonly children: ReactNode }) {
	return (
		<>
			<header
				data-ui="SiteHeader"
				className="masthead wrap"
			>
				<a
					className="wordmark"
					href="/"
				>
					Serakki<span>✦</span>
				</a>
				<nav>
					<a href="/download/">Download</a>
					<a href="/game/">The game</a>
					<a href="/editor/">The Editor</a>
					<a href="/agents/">For your agent</a>
				</nav>
			</header>
			<div className="release-strip">
				<p className="wrap">
					<strong>Free to play during the playtest</strong>
					<span>Available now, ahead of Steam Early Access.</span>
				</p>
			</div>
			<main>{children}</main>
			<footer
				data-ui="SiteFooter"
				className="wrap"
			>
				<a
					className="wordmark"
					href="/"
				>
					Serakki<span>✦</span>
				</a>
				<a href="https://www.youtube.com/@Serakki-Game">YouTube ↗</a>
				<a href="https://discord.gg/XtjRQgbdrK">Discord ↗</a>
				<a href="mailto:support@serakki.dev">support@serakki.dev</a>
				<p>Made by Marek Hanzal.</p>
			</footer>
		</>
	);
}
