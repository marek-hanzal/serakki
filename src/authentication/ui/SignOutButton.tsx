import { LoaderCircle, LogOut } from "lucide-react";
import { match } from "ts-pattern";
import { Button } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";
import { workspaceTabClassName } from "~/ui/constant/workspaceTabClassName";
import { useSignOutController } from "./useSignOutController";

/** Account actions keep the same owner while sign-out settles or offers a retry. */
export function SignOutButton({
	signOutFx,
	appearance = "workspace",
}: useSignOutController.Props & {
	readonly appearance?: "workspace" | "plain";
}) {
	const { pending, failed, signOutFn } = useSignOutController({
		signOutFx,
	});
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
	const Control = appearance === "plain" ? LinkButton : Button;
	const control = (
		<Control
			className={
				appearance === "plain"
					? "grid size-11 place-items-center text-foreground hover:text-accent hover:no-underline data-[ui-failed=true]:text-danger"
					: workspaceTabClassName
			}
			{...readDataUiFn({
				dataUi: "SignOut",
				state: {
					failed,
				},
			})}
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
		</Control>
	);
	if (appearance === "plain") return control;
	return (
		<Tooltip
			content={label}
			placement="right"
		>
			{control}
		</Tooltip>
	);
}
