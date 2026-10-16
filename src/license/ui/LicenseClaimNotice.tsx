import type { ReactNode } from "react";
import { LinkButtonLink } from "~/ui/ui/LinkButton";

export function LicenseClaimNotice({
	license,
	title,
	children,
	action,
}: {
	readonly license: string;
	readonly title: string;
	readonly children: ReactNode;
	readonly action: ReactNode;
}) {
	return (
		<section
			className="flex min-h-[460px] w-[480px] shrink-0 flex-col gap-6 rounded-3xl border border-line bg-surface p-10 text-foreground shadow-xl"
			data-ui="LicenseClaimNotice"
		>
			<h1 className="text-3xl font-semibold">{title}</h1>
			<p className="text-sm text-accent">{license}</p>
			<div className="text-sm leading-relaxed text-muted">{children}</div>
			<div className="mt-auto grid gap-4">
				{action}
				<LinkButtonLink to="/my/dashboard">Back to My Serakki</LinkButtonLink>
			</div>
		</section>
	);
}
