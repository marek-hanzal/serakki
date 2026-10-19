import { ArrowUpRight, Sparkle } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { siteIdentity } from "~/site-head/config/siteIdentity";

/** Public documents share one footer independently of their content and stylesheet. */
export function SiteFooter() {
	return (
		<footer
			data-ui="SiteFooter"
			className="relative mx-auto flex w-[min(1200px,100%_-_48px)] items-center justify-between gap-5 border-t border-border-dark py-[30px] font-body text-xs leading-[1.6] text-muted [border-image:linear-gradient(to_right,transparent,var(--color-border-dark),transparent)_1] max-[1280px]:grid max-[1280px]:w-[min(100%_-_40px,720px)] max-[1280px]:grid-cols-2 max-[1280px]:gap-x-3 max-[1280px]:gap-y-[18px] max-[1280px]:pt-7 max-[1280px]:pb-[calc(36px_+_env(safe-area-inset-bottom))] max-[1280px]:text-center"
		>
			<Link
				className="font-display text-[30px] font-bold tracking-[-1.5px] max-[1280px]:col-span-full max-[1280px]:mb-3 max-[1280px]:w-full"
				to="/"
			>
				Serakki
				<Sparkle className="ml-[7px] inline-block size-[18px] fill-current align-top text-accent" />
			</Link>
			<Link to="/register">Create an account</Link>
			<Link to="/login">Sign in</Link>
			<Link to="/legal/license">License</Link>
			<Link to="/legal/terms">Terms of Service</Link>
			<Link to="/legal/privacy">Privacy Policy</Link>
			<a href={siteIdentity.youtube}>
				YouTube{" "}
				<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
			</a>
			<a href={siteIdentity.discord}>
				Discord{" "}
				<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
			</a>
			<a
				className="max-[1280px]:col-span-full max-[1280px]:mt-1"
				href={siteIdentity.contact}
			>
				support@serakki.dev
			</a>
			<div className="grid justify-items-end gap-2 max-[1280px]:col-span-full max-[1280px]:w-full max-[1280px]:justify-items-center max-[1280px]:text-center">
				<p className="m-0">
					Made by {siteIdentity.author}.{" "}
					<Link
						className="ml-2 text-accent"
						to="/credits"
					>
						Credits
					</Link>
				</p>
				<a
					className="inline-flex items-center gap-1.5 font-semibold whitespace-nowrap text-accent hover:text-accent-hover"
					href={siteIdentity.madeIn.href}
				>
					<Sparkle className="size-3.5 shrink-0 fill-current" />{" "}
					{siteIdentity.madeIn.label}{" "}
					<ArrowUpRight className="ml-[0.25em] inline-block size-[1.15em] shrink-0 align-[-0.2em]" />
				</a>
			</div>
		</footer>
	);
}
