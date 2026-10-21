import { Link } from "@tanstack/react-router";
import { Bell, Check, RefreshCw } from "lucide-react";
import { match } from "ts-pattern";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { LinkButton } from "~/ui/ui/LinkButton";
import { useMailSubscriptionsController } from "./useMailSubscriptionsController";

const categories = [
	{
		category: "release",
		title: "Game releases",
		description: "Major releases, including Early Access and the full game.",
	},
	{
		category: "paid-dlc",
		title: "Paid DLC",
		description: "New paid expansions for Serakki.",
	},
	{
		category: "free-dlc",
		title: "Free DLC",
		description: "New free expansions for Serakki.",
	},
] as const;

export function MailSubscriptions(props: useMailSubscriptionsController.Props) {
	const { subscriptions, status, changeFn, retryFn, reloadFn } =
		useMailSubscriptionsController(props);
	const all = subscriptions?.length === categories.length;
	const pending = status === "saving";
	const failed = status === "read-error" || status === "save-error";
	return (
		<section
			className="mt-12 rounded-2xl border border-line bg-accent/5 p-8"
			{...readDataUiFn({
				dataUi: "MailSubscriptions",
				state: {
					status,
				},
			})}
		>
			<div className="flex items-center justify-between gap-6">
				<div className="flex items-center gap-3">
					<Bell className="size-6 text-accent" />
					<h2 className="text-2xl font-bold tracking-tight">Emails worth opening.</h2>
				</div>
				<div className="min-w-20 shrink-0 text-right text-sm text-muted">
					{match(status)
						.with("saving", () => "Saving…")
						.with("saved", () => (
							<span className="flex items-center justify-end gap-2 text-accent">
								<Check className="size-4" /> Saved.
							</span>
						))
						.with("save-error", () => "Not confirmed")
						.with("loading", "read-error", "ready", () => null)
						.exhaustive()}
				</div>
			</div>
			{subscriptions === undefined ? (
				<p className="mt-6 text-muted">
					{failed
						? "Your email preferences couldn’t be loaded."
						: "Loading email preferences…"}
				</p>
			) : (
				<>
					<label className="mt-6 flex cursor-pointer items-center justify-between gap-6 border-b border-line pb-5 font-semibold">
						All announcements
						<input
							className="size-5 shrink-0 cursor-pointer accent-accent disabled:cursor-default"
							type="checkbox"
							data-action="toggle all email announcements"
							checked={all}
							ref={(input) => {
								if (input) input.indeterminate = !all && subscriptions.length > 0;
							}}
							disabled={pending || failed}
							onChange={(event) =>
								changeFn({
									category: "all",
									subscribed: event.currentTarget.checked,
								})
							}
						/>
					</label>
					<div className="divide-y divide-line">
						{categories.map(({ category, title, description }) => (
							<label
								key={category}
								className="flex cursor-pointer items-center justify-between gap-6 py-5"
							>
								<span>
									<span className="block font-semibold">{title}</span>
									<span className="mt-1 block text-sm leading-relaxed text-muted">
										{description}
									</span>
								</span>
								<input
									className="size-5 shrink-0 cursor-pointer accent-accent disabled:cursor-default"
									type="checkbox"
									data-action={`toggle ${category} emails`}
									checked={subscriptions.includes(category)}
									disabled={pending || failed}
									onChange={(event) =>
										changeFn({
											category,
											subscribed: event.currentTarget.checked,
										})
									}
								/>
							</label>
						))}
					</div>
				</>
			)}
			{status === "save-error" ? (
				<p className="mt-4 text-sm text-muted">
					The change couldn’t be confirmed. Your last confirmed choices are shown.
				</p>
			) : null}
			{failed ? (
				<div className="mt-3 flex items-center gap-6">
					<LinkButton
						className="flex items-center gap-2 font-semibold text-accent"
						type="button"
						data-action="retry email preferences"
						onClick={retryFn}
					>
						<RefreshCw className="size-4" /> Try again
					</LinkButton>
					{status === "save-error" ? (
						<LinkButton
							className="font-semibold text-accent"
							type="button"
							data-action="reload email preferences"
							onClick={reloadFn}
						>
							Reload saved choices
						</LinkButton>
					) : null}
				</div>
			) : null}
			<p className="mt-6 border-t border-line pt-5 text-sm leading-relaxed text-muted">
				These are optional commercial emails. Sign-in, security and essential account
				messages stay separate.{" "}
				<Link
					className="text-accent underline underline-offset-4"
					data-action="read email privacy policy"
					to="/legal/privacy"
					target="_blank"
					rel="noreferrer"
					preload={false}
				>
					Privacy policy
				</Link>
			</p>
		</section>
	);
}
