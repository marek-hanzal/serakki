// long-file: 496 lines; one menu-intent owner: the action-claim lease, command and navigation settlement, panel receipts, F5/F9 admission and the settled notice read and retire one intent state.
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { match, P } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { RegistryContext, useAtom, useAtomValue } from "@effect/atom-react";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { RendererLifecycleOwnerAtom } from "~/application-runtime/atom/RendererLifecycleOwnerAtom";
import { Cause, Clock, Effect, Exit, Option } from "effect";
import {
	useCallback,
	use,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import type { PackageGameEngine as Game } from "~/installed-game/type/PackageGameEngine";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { gameMenuCommandAtom } from "~/game-menu/atom/gameMenuCommandAtom";
import { readGameMenuNoticeDeadlineFx } from "~/game-menu/fx/readGameMenuNoticeDeadlineFx";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

const errorMessageFn = (error: unknown) => {
	const workerError = GameWorkerErrorSchema.safeParse(error);
	if (workerError.success) return workerError.data.message;
	const message = match(error)
		.with(P.instanceOf(Error), ({ message }) => message)
		.with(P.string, (message) => message)
		.otherwise(() => undefined);
	return message?.trim() ? message : "That didn't work. Please try again.";
};

interface NavigationFailure {
	readonly error: unknown;
	readonly noticeExpiresAt: number;
}

interface MenuIntentState {
	readonly supersededCommand?: object;
	readonly panel?: {
		readonly kind: GameMenuControl.Panel;
		readonly completeFn: () => void;
	};
	readonly resetConfirmation?: object;
	readonly navigationFailure?: NavigationFailure;
	readonly navigationCause?: Cause.Cause<unknown>;
}

interface MenuLease {
	readonly owner: object;
	completeActionFn?: () => void;
}

interface Feedback {
	readonly status: string;
	readonly noticeExpiresAt?: number;
}

// This timer projects a settled outcome's deadline without extending command admission.
const noticeExpiredAtom = Atom.family((deadline: number | undefined) =>
	RendererCommandRuntime.atom(
		Effect.gen(function* () {
			if (deadline !== undefined) {
				const remaining = deadline - (yield* Clock.currentTimeMillis);
				if (remaining > 0) yield* Effect.sleep(remaining);
			}
			return true;
		}),
		{
			initialValue: false,
		},
	).pipe(Atom.setIdleTTL(0)),
);

export namespace useGameMenuActions {
	export interface Output {
		readonly status: string | null;
		readonly pending: boolean;
		readonly activeAction: GameMenuControl.Action | null;
		readonly actionDisabled: boolean;
		readonly confirmingReset: boolean;
		readonly setConfirmingResetFn: (value: boolean) => void;
		readonly closeFn: () => void;
		readonly panel: GameMenuControl.Panel | undefined;
		readonly openSettingsFn: () => void;
		readonly openCheatsFn: () => void;
		readonly closePanelFn: () => boolean;
		readonly requestMainMenuFn: () => void;
		readonly requestSaveFn: () => void;
		readonly requestLoadFn: (slot: GameSaveSlotSchema.Type) => void;
		readonly requestSaveAndExitFn?: () => void;
		readonly requestHardResetFn: () => void;
	}
}

/**
 * Orchestrates menu intent without taking Game lifecycle ownership. Local save
 * remains an exact-Game command; save-and-exit requests the application
 * close handshake; leave/reset delegate resource mutation to the selected host;
 * Settings and Cheats retain a local panel receipt. The action claim serializes
 * these paths until their command or navigation request settles.
 */
export const useGameMenuActions = ({
	game,
	phase,
	navigation,
}: {
	readonly game: Game;
	readonly phase: GameMenuControl.Phase;
	readonly navigation: GameMenuNavigation;
}): useGameMenuActions.Output => {
	const { translate } = useGameTranslation();
	const registry = use(RegistryContext);
	const menu = useGameMenuControl();
	const lifecycle = useAtomValue(RendererLifecycleOwnerAtom);
	const owner = useMemo(() => {
		const stateRef = AtomRef.make<MenuIntentState>({});
		return {
			stateRef,
			readStateFn: () => stateRef.value,
			subscribeFn: (notifyFn: () => void) => stateRef.subscribe(notifyFn),
		};
	}, [
		game,
	]);
	const intent = useSyncExternalStore(owner.subscribeFn, owner.readStateFn, owner.readStateFn);
	const leaseRef = useRef<MenuLease | undefined>(undefined);
	useLayoutEffect(() => {
		const lease: MenuLease = {
			owner,
		};
		leaseRef.current = lease;
		return () => {
			leaseRef.current = undefined;
			// Retirement releases this UI claim; accepted host work keeps its own settlement owner.
			lease.completeActionFn?.();
		};
	}, [
		owner,
	]);
	const dialogVisible = phase === "entering" || phase === "open";
	useLayoutEffect(() => {
		if (!dialogVisible) return;
		// A confirmation belongs to this displayed menu, not the next opening of the same Game.
		return () => {
			owner.stateRef.set({
				...owner.stateRef.value,
				resetConfirmation: undefined,
				panel: undefined,
			});
		};
	}, [
		owner,
		dialogVisible,
	]);
	const commandAtom = gameMenuCommandAtom(game);
	const [commandResult, runCommandFn] = useAtom(commandAtom);
	const navigationError = intent.navigationFailure;
	const { navigationCause, resetConfirmation } = intent;
	const savePending = menu.activeAction === "save";
	const saveAndExitPending = menu.activeAction === "save-and-exit";
	const retired = useSyncExternalStore(
		game.presentation.subscribeFn,
		game.presentation.isRetiredFn,
		game.presentation.isRetiredFn,
	);
	const pending = retired || menu.activeAction !== null || commandResult.waiting;
	const actionDisabled = phase !== "open" || pending;
	if (navigationCause !== undefined) throw navigationCause;
	if (AsyncResult.isFailure(commandResult) && !commandResult.waiting) {
		throw commandResult.cause;
	}
	const settledCommand =
		AsyncResult.isSuccess(commandResult) && !commandResult.waiting
			? commandResult.value
			: undefined;
	const commandFailure = (() => {
		if (settledCommand === undefined || Exit.isSuccess(settledCommand.exit)) return undefined;
		if (Cause.hasInterruptsOnly(settledCommand.exit.cause)) {
			throw settledCommand.exit.cause;
		}
		const failure = readExactCauseFailureFn(settledCommand.exit.cause);
		if (Option.isNone(failure)) {
			game.failStopFn("presentation", settledCommand.exit.cause);
			throw settledCommand.exit.cause;
		}
		if (settledCommand === intent.supersededCommand) return undefined;
		return {
			command: settledCommand.command,
			error: failure.value,
			noticeExpiresAt: settledCommand.noticeExpiresAt,
		};
	})();
	const successfulCommand =
		settledCommand !== undefined &&
		settledCommand !== intent.supersededCommand &&
		Exit.isSuccess(settledCommand.exit)
			? settledCommand
			: undefined;

	useEffect(() => {
		const isSaveAction = menu.activeAction === "save" || menu.activeAction === "save-and-exit";
		if (!isSaveAction || commandResult.waiting || AsyncResult.isInitial(commandResult)) return;
		if (leaseRef.current?.owner === owner) leaseRef.current.completeActionFn?.();
	}, [
		commandResult,
		menu.activeAction,
		owner,
	]);

	const claimActionFn = (action: GameMenuControl.Action) => {
		const lease = leaseRef.current;
		if (lease?.owner !== owner || game.presentation.isRetiredFn()) return;
		// Claim before host work; a previous settled save cannot release the new receipt.
		// The exact resource joins presentation retirement before its session is disposed.
		if (!flushSync(() => menu.beginActionFn(action))) return;
		const completeFn = () => {
			// A late finally can release only its own receipt, never a successor's identical action.
			if (lease.completeActionFn !== completeFn) return;
			lease.completeActionFn = undefined;
			menu.completeActionFn(action);
		};
		lease.completeActionFn = completeFn;
		const previousCommand = registry.get(commandAtom);
		owner.stateRef.set({
			resetConfirmation: owner.stateRef.value.resetConfirmation,
			// A new intent supersedes feedback, while the command Atom retains its settlement.
			supersededCommand: AsyncResult.isSuccess(previousCommand)
				? previousCommand.value
				: undefined,
		});
		return {
			lease,
			completeFn,
		};
	};

	const reportNavigationFailureFn = (lease: MenuLease, error: unknown) => {
		if (leaseRef.current !== lease) return;
		let rejection = error;
		if (Cause.isCause(error)) {
			const failure = readExactCauseFailureFn(error);
			if (Option.isNone(failure)) {
				if (!Cause.hasInterruptsOnly(error)) game.failStopFn("presentation", error);
				owner.stateRef.set({
					supersededCommand: owner.stateRef.value.supersededCommand,
					navigationCause: error,
				});
				return;
			}
			rejection = failure.value;
		}
		owner.stateRef.set({
			supersededCommand: owner.stateRef.value.supersededCommand,
			navigationFailure: {
				error: rejection,
				noticeExpiresAt: RendererRuntime.runSync(readGameMenuNoticeDeadlineFx),
			},
		});
	};

	const requestNavigationFn = (
		action: Exclude<GameMenuControl.Action, "save" | "save-and-exit" | GameMenuControl.Panel>,
		requestFn: (lease: MenuLease) => Promise<unknown>,
	) => {
		const claim = claimActionFn(action);
		if (claim === undefined) return;
		void (async () => {
			try {
				await requestFn(claim.lease);
			} catch (error) {
				reportNavigationFailureFn(claim.lease, error);
			} finally {
				claim.completeFn();
			}
		})();
	};

	const panel = intent.panel;
	const closePanelFn = useCallback(() => {
		if (
			panel === undefined ||
			leaseRef.current?.owner !== owner ||
			owner.stateRef.value.panel !== panel
		)
			return false;
		owner.stateRef.set({
			supersededCommand: owner.stateRef.value.supersededCommand,
		});
		panel.completeFn();
		return true;
	}, [
		owner,
		panel,
	]);
	const openPanelFn = (kind: GameMenuControl.Panel) => {
		if (kind === "cheats" && !registry.get(CheatAvailabilityAtom)) return;
		const claim = claimActionFn(kind);
		if (claim === undefined) return;
		owner.stateRef.set({
			supersededCommand: owner.stateRef.value.supersededCommand,
			panel: {
				kind,
				completeFn: claim.completeFn,
			},
		});
	};

	const requestMainMenuFn = () => requestNavigationFn("main-menu", navigation.mainMenuFn);

	const requestLoadFn = (slot: GameSaveSlotSchema.Type) => {
		const isCurrentNavigationFn = navigation.captureLoadAdmissionFn();
		if (!isCurrentNavigationFn()) return;
		requestNavigationFn("load", async (lease) => {
			const exit = await RendererRuntime.runPromiseExit(game.listSavesFx);
			if (
				leaseRef.current !== lease ||
				game.presentation.isRetiredFn() ||
				!isCurrentNavigationFn()
			)
				return;
			if (Exit.isFailure(exit)) {
				reportNavigationFailureFn(lease, exit.cause);
				return;
			}
			if (!exit.value.some((save) => save.slot === slot && save.savedAt !== null)) {
				reportNavigationFailureFn(
					lease,
					new Error(
						slot === "manual"
							? "Manual save is unavailable."
							: "Selected save is unavailable.",
					),
				);
				return;
			}
			return navigation.loadFn(slot);
		});
	};

	const requestSaveFn = () => {
		if (claimActionFn("save") === undefined) return;
		runCommandFn("save");
	};

	const requestSaveAndExitFn = () => {
		if (claimActionFn("save-and-exit") === undefined) return;
		runCommandFn("save-and-exit");
	};

	const setConfirmingResetFn = (value: boolean) => {
		if (leaseRef.current?.owner !== owner || !dialogVisible) return;
		owner.stateRef.set({
			...owner.stateRef.value,
			resetConfirmation: value ? {} : undefined,
		});
	};
	const requestHardResetFn = () => {
		if (
			resetConfirmation === undefined ||
			owner.stateRef.value.resetConfirmation !== resetConfirmation
		)
			return;
		requestNavigationFn("hard-reset", navigation.hardResetFn);
	};

	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "F5" && event.key !== "F9") return;
			if (event.defaultPrevented || hasModifierKeyFn(event)) return;
			event.preventDefault();
			const canRunShortcut = phase === "closed" || phase === "open";
			if (event.repeat || pending || !canRunShortcut) return;
			if (event.key === "F5") requestSaveFn();
			else requestLoadFn("manual");
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	});

	const feedback = match({
		saveAndExitPending,
		savePending,
		commandFailure,
		navigationError,
		activeAction: menu.activeAction,
		successfulCommand,
	})
		.returnType<Feedback | undefined>()
		.with(
			{
				saveAndExitPending: true,
			},
			() => undefined,
		)
		.with(
			{
				savePending: true,
			},
			() => ({
				status: translate("Saving…"),
			}),
		)
		.with(
			{
				commandFailure: P.nonNullable,
			},
			({ commandFailure }) => {
				const label = commandFailure.command === "save-and-exit" ? "Save and exit" : "Save";
				return {
					status: `${translate(`${label} failed:`)} ${errorMessageFn(commandFailure.error)}`,
					noticeExpiresAt: commandFailure.noticeExpiresAt,
				};
			},
		)
		.with(
			{
				navigationError: P.not(undefined),
			},
			({ navigationError }) => ({
				status: `${translate("Navigation failed:")} ${translate(errorMessageFn(navigationError.error))}`,
				noticeExpiresAt: navigationError.noticeExpiresAt,
			}),
		)
		.with(
			{
				activeAction: P.union("load", "settings", "cheats"),
			},
			() => undefined,
		)
		.with(
			{
				activeAction: P.union("main-menu", "hard-reset"),
			},
			() => ({
				status: translate("One moment…"),
			}),
		)
		.with(
			{
				successfulCommand: {
					command: "save-and-exit",
				},
			},
			() => undefined,
		)
		.with(
			{
				successfulCommand: {
					command: "save",
				},
			},
			({ successfulCommand }) => ({
				status: translate("Saved."),
				noticeExpiresAt: successfulCommand.noticeExpiresAt,
			}),
		)
		.otherwise(() => undefined);
	const expiry = useAtomValue(noticeExpiredAtom(feedback?.noticeExpiresAt));
	if (AsyncResult.isFailure(expiry) && !expiry.waiting) throw expiry.cause;
	const expired = AsyncResult.isSuccess(expiry) && expiry.value;
	const status =
		feedback?.noticeExpiresAt !== undefined && expired ? null : (feedback?.status ?? null);

	return {
		status,
		pending,
		activeAction: menu.activeAction,
		actionDisabled,
		confirmingReset: resetConfirmation !== undefined,
		setConfirmingResetFn,
		closeFn: menu.closeFn,
		panel: panel?.kind,
		openSettingsFn: () => openPanelFn("settings"),
		openCheatsFn: () => openPanelFn("cheats"),
		closePanelFn,
		requestMainMenuFn,
		requestSaveFn,
		requestLoadFn,
		requestSaveAndExitFn:
			lifecycle?.requestCloseFx === undefined ? undefined : requestSaveAndExitFn,
		requestHardResetFn,
	};
};
