import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import type { ReactNode } from "react";

/** Invalid and unsent links share the same recovery heading in both account-entry flows. */
export const accountNoticeTitle = {
	expired: (
		<>
			Let’s get you
			<br />
			<em className="text-accent-paper not-italic">a fresh link.</em>
		</>
	),
	unavailable: (
		<>
			Your link
			<br />
			<em className="text-accent-paper not-italic">couldn’t be sent.</em>
		</>
	),
} as const;

/** Every account outcome keeps the same paper frame and a reserved action area. */
export function AccountNotice({
	title,
	children,
	actions,
}: {
	readonly title: ReactNode;
	readonly children: ReactNode;
	readonly actions: ReactNode;
}) {
	return (
		<section
			className={`${accountControlClassName.form} flex flex-col`}
			data-ui="AccountNotice"
		>
			<h2 className={accountControlClassName.heading}>{title}</h2>
			<div className="my-6 text-sm leading-[1.75] text-muted-paper [&_p+p]:mt-4.5">
				{children}
			</div>
			<div className="mt-auto grid gap-4.5">{actions}</div>
		</section>
	);
}
