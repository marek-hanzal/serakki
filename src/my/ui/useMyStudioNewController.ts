import { type FormEvent, type MouseEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readProjectIdCollisionErrorFn } from "~/project-authoring/fn/readProjectIdCollisionErrorFn";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

export namespace useMyStudioNewController {
	export interface Output {
		readonly projectId: string;
		readonly pending: boolean;
		readonly fieldError: string | undefined;
		readonly error: string | undefined;
		readonly changeProjectIdFn: (value: string) => void;
		readonly submitFn: (event: FormEvent<HTMLFormElement>) => void;
		readonly cancelFn: (event: MouseEvent<HTMLAnchorElement>) => void;
	}
}

/** One creation page owns its draft and completion navigation; the shared command owns the write. */
export const useMyStudioNewController = (): useMyStudioNewController.Output => {
	const router = useRouter();
	const [visit] = useState(() => router.state.location);
	const [projectId, setProjectId] = useState("");
	const [submitted, setSubmitted] = useState(false);
	const actions = useProjectCatalogActions();
	const attempt = useExclusiveAction<object>();
	const delivered = useRef<object | null>(null);
	const completed = attempt.active !== null && actions.completedIdentity === attempt.active;
	const pending = actions.blocked || completed;
	const error =
		attempt.active !== null && actions.request?.identity === attempt.active
			? actions.error
			: undefined;
	const collision = readProjectIdCollisionErrorFn(error);
	const parsed = IdSchema.safeParse(projectId);
	const fieldError = !parsed.success ? "Give your project an ID." : collision;
	const errorMessage = error instanceof Error ? error.message : String(error);

	useEffect(() => {
		const identity = attempt.active;
		const command = actions.request?.command;
		if (
			!completed ||
			identity === null ||
			delivered.current === identity ||
			command?.action !== "create"
		)
			return;
		delivered.current = identity;
		// A retained write may settle after another navigation has already been accepted.
		if (router.state.location !== visit) return;
		void router.navigate({
			to: "/my/studio/$projectId/items/list",
			params: {
				projectId: command.projectId,
			},
			replace: true,
		});
	}, [
		actions.request,
		attempt.active,
		completed,
		router,
		visit,
	]);

	return {
		projectId,
		pending,
		fieldError: submitted ? fieldError : undefined,
		error: collision === undefined && error !== undefined ? errorMessage : undefined,
		changeProjectIdFn: (value) => {
			if (actions.readBlockedFn()) return;
			const active = attempt.readActiveFn();
			if (active !== attempt.active || (active !== null && error === undefined)) return;
			if (active !== null) attempt.releaseFn(active);
			setProjectId(value);
			setSubmitted(false);
		},
		submitFn: (event) => {
			event.preventDefault();
			if (actions.readBlockedFn()) return;
			const active = attempt.readActiveFn();
			if (active !== attempt.active || (active !== null && error === undefined)) return;
			setSubmitted(true);
			if (!parsed.success) return;
			if (active !== null) attempt.releaseFn(active);
			const identity = {};
			if (attempt.claimFn(identity)) actions.createProjectFn(parsed.data, identity);
		},
		cancelFn: (event) => {
			if (actions.readBlockedFn() || (attempt.readActiveFn() !== null && error === undefined))
				event.preventDefault();
		},
	};
};
