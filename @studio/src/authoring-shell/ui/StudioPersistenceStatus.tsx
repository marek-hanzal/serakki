import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Option } from "effect";
import { CircleAlert, LoaderCircle, Save } from "lucide-react";
import { match, P } from "ts-pattern";

import { StudioPersistenceStatusAtom } from "~studio/authoring-session/atom/StudioPersistenceStatusAtom";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Tooltip } from "~/primitive/ui/Tooltip";

/** Keeps background persistence failures visible independently from an entity form's Save. */
export const StudioPersistenceStatus = ({ projectId }: { readonly projectId: string }) => {
	const result = useAtomValue(StudioPersistenceStatusAtom(projectId));
	const status = Option.getOrUndefined(AsyncResult.value(result));
	const unavailable = AsyncResult.isFailure(result);
	if (status == null && !unavailable) return null;
	const error = unavailable ? "Autosave status is unavailable." : status?.error;
	const pending = status?.pending === true;
	const { Icon, message } = match({
		unavailable,
		error,
		pending,
	})
		.with(
			{
				unavailable: true,
			},
			() => ({
				Icon: CircleAlert,
				message: "Autosave status is unavailable.",
			}),
		)
		.with(
			{
				error: P.string,
			},
			({ error }) => ({
				Icon: CircleAlert,
				message: `Autosave failed. Retrying automatically. ${error}`,
			}),
		)
		.with(
			{
				pending: true,
			},
			() => ({
				Icon: LoaderCircle,
				message: "Saving project…",
			}),
		)
		.otherwise(() => ({
			Icon: Save,
			message: "Project saved",
		}));
	return (
		<Tooltip
			content={message}
			placement="right"
		>
			<div
				className="flex size-11 shrink-0 items-center justify-center text-muted data-[ui-error=true]:text-danger"
				{...readDataUiFn({
					dataUi: "StudioPersistenceStatus",
					state: {
						error: error !== undefined,
						pending,
					},
				})}
			>
				<Icon
					className="size-5 data-[ui-pending=true]:animate-spin"
					data-ui-pending={pending && error === undefined}
				/>
			</div>
		</Tooltip>
	);
};
