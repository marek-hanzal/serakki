import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { homeProductFacts } from "../constant/homeProductFacts";

/** Landing registration retains the Mini claim intent; claiming remains an explicit decision. */
export function RegistrationAction({
	className = "",
	label = "Start my adventure",
}: {
	readonly className?: string;
	readonly label?: string;
}) {
	return (
		<Link
			data-action="create free serakki account"
			className={`inline-flex min-h-18 items-center justify-between gap-5 rounded-[18px_18px_30px_18px] bg-accent px-6 py-4 font-display text-[22px] leading-tight font-[750] text-ink no-underline shadow-[0_6px_0_var(--color-accent-paper)] transition-[background,transform,box-shadow] duration-180 hover:bg-accent-hover hover:text-ink active:translate-y-1 active:shadow-[0_2px_0_var(--color-accent-paper)] max-[1280px]:gap-4 max-[1280px]:px-5 max-[1280px]:text-[clamp(16px,4.6vw,22px)] ${className}`}
			to="/register"
			search={{
				return: homeProductFacts.account.destination,
			}}
		>
			{label}
			<ArrowRight className="size-7 shrink-0 max-[1280px]:size-6" />
		</Link>
	);
}
