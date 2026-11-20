import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { match } from "ts-pattern";

import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { overlayFocusableSelector } from "~/primitive/constant/overlayFocusableSelector";

const visibleDialog = {
	opacity: 1,
	scale: 1,
	y: 0,
	filter: "blur(0px)",
};

const exitingDialog = {
	opacity: 0,
	scale: 0.985,
	y: 6,
	filter: "blur(5px)",
};

interface DialogLifetime {
	active: boolean;
	origin: HTMLElement | null;
	shell: HTMLElement | null;
}

export namespace useGameMenuDialogController {
	export interface Props {
		readonly game: Pick<GameWorkerClient, "sessionId">;
		readonly phase: Exclude<GameMenuControl.Phase, "closed">;
		readonly panel?: GameMenuControl.Panel;
	}

	export interface Output {
		readonly overlayRef: RefObject<HTMLDivElement | null>;
		readonly settingsTriggerRef: RefObject<HTMLButtonElement | null>;
		readonly cheatsTriggerRef: RefObject<HTMLButtonElement | null>;
		readonly backdropOpacity: number;
		readonly completeMotionPhaseFn: () => void;
		readonly dialog: typeof visibleDialog | typeof exitingDialog;
	}
}

/** The displayed session owns motion callbacks and returns focus only after an accepted exit. */
export const useGameMenuDialogController = ({
	game,
	phase,
	panel,
}: useGameMenuDialogController.Props): useGameMenuDialogController.Output => {
	const { completeEnterFn, completeExitFn, readPhaseFn } = useGameMenuControl();
	const overlayRef = useRef<HTMLDivElement>(null);
	const settingsTriggerRef = useRef<HTMLButtonElement>(null);
	const cheatsTriggerRef = useRef<HTMLButtonElement>(null);
	const previousPanel = useRef(panel);
	useLayoutEffect(() => {
		// Return after the retained menu has left inert in this DOM commit.
		if (previousPanel.current !== undefined && panel === undefined)
			(previousPanel.current === "settings"
				? settingsTriggerRef
				: cheatsTriggerRef
			).current?.focus();
		previousPanel.current = panel;
	}, [
		panel,
	]);
	const lifetime = useMemo<DialogLifetime>(
		() => ({
			active: false,
			origin: null,
			shell: null,
		}),
		[
			game.sessionId,
		],
	);
	useLayoutEffect(() => {
		const overlay = overlayRef.current;
		const origin = document.activeElement;
		lifetime.active = true;
		// Replacement can retain this DOM. Its own Menu button is never a Board return target.
		lifetime.origin =
			origin instanceof HTMLElement && !overlay?.contains(origin) ? origin : null;
		lifetime.shell = overlay?.closest<HTMLElement>('[data-ui="GameShell"]') ?? null;
		return () => {
			lifetime.active = false;
			lifetime.origin = null;
			lifetime.shell = null;
		};
	}, [
		lifetime,
	]);
	useLayoutEffect(() => {
		if (phase === "open" && lifetime.active)
			overlayRef.current?.querySelector<HTMLElement>(overlayFocusableSelector)?.focus();
	}, [
		phase,
		lifetime,
	]);
	const completeMotionPhaseFn = useCallback(() => {
		if (!lifetime.active) return;
		match(phase)
			.with("entering", () => {
				completeEnterFn();
			})
			.with("open", () => undefined)
			.with("exiting", () => {
				if (!completeExitFn() || !lifetime.active || readPhaseFn() !== "closed") return;
				// Synchronous subscribers may already have reopened Menu or retired this session.
				if (lifetime.shell?.isConnected !== true) return;
				if (lifetime.origin?.isConnected === true) lifetime.origin.focus();
				else lifetime.shell.focus();
			})
			.exhaustive();
	}, [
		completeEnterFn,
		completeExitFn,
		readPhaseFn,
		phase,
		lifetime,
	]);
	const visual = match(phase)
		.with("entering", "open", () => ({
			backdropOpacity: 1,
			dialog: visibleDialog,
		}))
		.with("exiting", () => ({
			backdropOpacity: 0,
			dialog: exitingDialog,
		}))
		.exhaustive();
	return {
		overlayRef,
		settingsTriggerRef,
		cheatsTriggerRef,
		backdropOpacity: visual.backdropOpacity,
		completeMotionPhaseFn,
		dialog: visual.dialog,
	};
};
