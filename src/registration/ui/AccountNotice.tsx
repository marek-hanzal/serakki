import type { ReactNode } from "react";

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
			className="registration-form account-notice"
			data-ui="AccountNotice"
		>
			<h2>{title}</h2>
			<div className="account-notice-copy">{children}</div>
			<div className="account-notice-actions">{actions}</div>
		</section>
	);
}
