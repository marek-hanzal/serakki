import { ArrowUpRight, Sparkle } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";

/** Public documents share one footer independently of their content and stylesheet. */
export function SiteFooter() {
	return (
		<footer
			data-ui="SiteFooter"
			className="relative mx-auto w-[min(1200px,100%_-_48px)] border-t border-border-dark py-[30px] font-body text-xs leading-[1.6] text-muted [border-image:linear-gradient(to_right,transparent,var(--color-border-dark),transparent)_1] max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:pt-7 max-[1280px]:pb-[calc(36px_+_env(safe-area-inset-bottom))] max-[1280px]:text-center"
		>
			<div className="flex items-center justify-between gap-5 max-[1280px]:grid max-[1280px]:grid-cols-2 max-[1280px]:gap-x-3 max-[1280px]:gap-y-[18px]">
				<Link
					className="font-display text-[30px] font-bold tracking-[-1.5px] max-[1280px]:col-span-full max-[1280px]:mb-3 max-[1280px]:w-full"
					to="/"
				>
					Serakki
					<Sparkle className="ml-[7px] inline-block size-[18px] fill-current align-top text-accent" />
				</Link>
				<Link to="/register">Create an account</Link>
				<Link to="/login">Sign in</Link>
				<Link to="/timeline">Timeline</Link>
				<Link to="/changelog">Changelog</Link>
				<Link to="/wiki">Knowledge</Link>
				<Link to="/legal/license">License</Link>
				<Link to="/legal/terms">Terms of Service</Link>
				{/* @PLAYTEST Review this public link when archiving the phase terms. */}
				<Link to="/legal/playtest">Playtest</Link>
				<Link to="/legal/privacy">Privacy Policy</Link>
				<Link to="/credits">Credits</Link>
				<a href={serakkiIdentity.youtube}>
					YouTube{" "}
					<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
				</a>
				<a href={serakkiIdentity.discord}>
					Discord{" "}
					<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
				</a>
				<a href={serakkiIdentity.x}>
					X{" "}
					<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
				</a>
				<a
					className="max-[1280px]:col-span-full max-[1280px]:mt-1"
					href={serakkiIdentity.contact}
				>
					support@serakki.dev
				</a>
			</div>
			<div className="mt-6 grid justify-items-center gap-2 text-center">
				<p className="m-0">Made by {serakkiIdentity.author}.</p>
				<a
					className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap text-accent hover:text-accent-hover"
					href={serakkiIdentity.madeIn.href}
				>
					<Sparkle className="size-3.5 shrink-0 fill-current" />{" "}
					{serakkiIdentity.madeIn.label}{" "}
					<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
				</a>
			</div>
		</footer>
	);
}
