import { Effect } from "effect";
import { useState } from "react";
import { LoaderCircle, LogOut } from "lucide-react";
import { match } from "ts-pattern";
import { Button } from "~/ui/ui/Button";
import { Tooltip } from "~/ui/ui/Tooltip";
import { workspaceTabClassName } from "~/ui/ui/WorkspaceNavigation";
import type { BrowserAuth } from "../type/BrowserAuth";

/** The account rail retains its position while sign-out settles or offers a retry. */
export function SignOutButton({ signOutFx }: { readonly signOutFx: BrowserAuth["signOutFx"] }) {
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);
	const label = match({
		failed,
		pending,
	})
		.with(
			{
				failed: true,
			},
			() => "Sign out failed. Try again.",
		)
		.with(
			{
				pending: true,
			},
			() => "Signing out…",
		)
		.otherwise(() => "Sign out");
	return (
		<Tooltip
			content={label}
			placement="right"
		>
			<Button
				className={workspaceTabClassName}
				data-ui="SignOut"
				disabled={pending}
				cursorIntent={pending ? "progress" : undefined}
				onClick={() => {
					setPending(true);
					setFailed(false);
					void Effect.runPromise(signOutFx)
						.catch(() => setFailed(true))
						.finally(() => setPending(false));
				}}
			>
				{pending ? (
					<LoaderCircle className="size-5 animate-spin" />
				) : (
					<LogOut className="size-5" />
				)}
			</Button>
		</Tooltip>
	);
}
