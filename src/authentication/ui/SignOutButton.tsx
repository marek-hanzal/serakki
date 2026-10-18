import { LoaderCircle, LogOut } from "lucide-react";
import { match } from "ts-pattern";
import { Button } from "~/ui/ui/Button";
import { Tooltip } from "~/ui/ui/Tooltip";
import { workspaceTabClassName } from "~/ui/ui/WorkspaceNavigation";
import { useSignOutController } from "./useSignOutController";

/** The account rail retains its position while sign-out settles or offers a retry. */
export function SignOutButton(props: useSignOutController.Props) {
	const { pending, failed, signOutFn } = useSignOutController(props);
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
				className={`${workspaceTabClassName} h-14 flex-col gap-1 text-xs`}
				data-ui="SignOut"
				data-action="sign out"
				disabled={pending}
				cursorIntent={pending ? "progress" : undefined}
				onClick={() => void signOutFn()}
			>
				{pending ? (
					<LoaderCircle className="size-5 animate-spin" />
				) : (
					<LogOut className="size-5" />
				)}
				<span>Sign out</span>
			</Button>
		</Tooltip>
	);
}
