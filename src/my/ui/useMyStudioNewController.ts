import {
	type FormEvent,
	type MouseEvent,
	useContext,
	useLayoutEffect,
	useMemo,
	useState,
} from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { Cause, Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readProjectIdCollisionErrorFn } from "~/project-authoring/fn/readProjectIdCollisionErrorFn";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useMyStudioNewController {
	export interface Output {
		readonly projectId: string;
		readonly created: boolean;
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
	const registry = useContext(RegistryContext);
	const navigationPending = useRouterState({
		select: (state) => state.status === "pending",
	});
	// Native Back restores the entry; its newly parsed location is only a projection.
	const [visitKey] = useState(() => router.state.location.state.__TSR_key);
	const [projectId, setProjectId] = useState("");
	const [submitted, setSubmitted] = useState(false);
	const actions = useProjectCatalogActions();
	const attempt = useExclusiveAction<object>();
	const completed = attempt.active !== null && actions.completedIdentity === attempt.active;
	const command = actions.request?.command;
	const createdProjectId =
		completed && command?.action === "create" ? command.projectId : undefined;
	const createError =
		attempt.active !== null && actions.request?.identity === attempt.active
			? actions.error
			: undefined;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			registry,
			router,
			visitKey,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	// The completed command remains canonical; this Atom owns only opening that exact project.
	const navigationAtom = useMemo(
		() =>
			Atom.make(
				// Atom reads can flush Effect yields during render; a microtask defers navigation.
				Effect.promise(() => Promise.resolve()).pipe(
					Effect.andThen(
						Effect.suspend(() => {
							if (
								createdProjectId === undefined ||
								!owner.active ||
								router.state.location.state.__TSR_key !== visitKey ||
								router.state.status === "pending"
							)
								return Effect.void;
							const { request, result } = registry.get(ProjectCatalogCommandAtom);
							if (
								request?.identity !== attempt.active ||
								request.command.action !== "create" ||
								request.command.projectId !== createdProjectId
							)
								return Effect.void;
							if (
								result.waiting ||
								!AsyncResult.isSuccess(result) ||
								result.value !== attempt.active
							)
								return Effect.void;
							return Effect.tryPromise({
								try: () =>
									router.navigate({
										to: "/my/studio/$projectId",
										params: {
											projectId: createdProjectId,
										},
										replace: true,
									}),
								catch: (cause) => cause,
							}).pipe(
								Effect.catch((cause) =>
									Cause.isCause(cause)
										? Effect.failCause(cause)
										: Effect.fail(cause),
								),
							);
						}),
					),
				),
			).pipe(Atom.setIdleTTL(0)),
		[
			attempt.active,
			createdProjectId,
			owner,
			registry,
			router,
			visitKey,
		],
	);
	const navigation = useAtomValue(navigationAtom);
	const readOpeningFn = () => {
		const current = registry.get(navigationAtom);
		return (
			createdProjectId !== undefined && (current.waiting || AsyncResult.isInitial(current))
		);
	};
	const opening =
		createdProjectId !== undefined && (navigation.waiting || AsyncResult.isInitial(navigation));
	const pending = actions.blocked || opening || navigationPending;
	const error = createError ?? Effect.runSync(readSettledAsyncResultErrorFx(navigation));
	const collision = readProjectIdCollisionErrorFn(createError);
	const parsed = IdSchema.safeParse(projectId);
	const fieldError = !parsed.success ? "Give your project an ID." : collision;
	const errorMessage = error instanceof Error ? error.message : String(error);
	const canActFn = () =>
		owner.active &&
		router.state.location.state.__TSR_key === visitKey &&
		router.state.status !== "pending" &&
		!actions.readBlockedFn();

	return {
		projectId,
		created: createdProjectId !== undefined,
		pending,
		fieldError: submitted ? fieldError : undefined,
		error: collision === undefined && error !== undefined ? errorMessage : undefined,
		changeProjectIdFn: (value) => {
			if (!canActFn() || createdProjectId !== undefined) return;
			const active = attempt.readActiveFn();
			if (active !== attempt.active || (active !== null && createError === undefined)) return;
			if (active !== null) attempt.releaseFn(active);
			setProjectId(value);
			setSubmitted(false);
		},
		submitFn: (event) => {
			event.preventDefault();
			if (!canActFn()) return;
			if (createdProjectId !== undefined) {
				if (!readOpeningFn()) registry.refresh(navigationAtom);
				return;
			}
			const active = attempt.readActiveFn();
			if (active !== attempt.active || (active !== null && createError === undefined)) return;
			setSubmitted(true);
			if (!parsed.success) return;
			if (active !== null) attempt.releaseFn(active);
			const identity = {};
			// biome-ignore lint/plugin/review-if-heavy-block: Validate the draft and release any prior attempt before claiming ownership for the new create command.
			if (attempt.claimFn(identity)) actions.createProjectFn(parsed.data, identity);
		},
		cancelFn: (event) => {
			if (
				// biome-ignore lint/plugin/review-long-condition: Cancellation is blocked during navigation or while the owned creation has no settled result.
				!canActFn() ||
				readOpeningFn() ||
				(attempt.readActiveFn() !== null &&
					createdProjectId === undefined &&
					createError === undefined)
			)
				event.preventDefault();
		},
	};
};
