// long-file: 288 lines; one draft-session owner: retention, conflict confirmation, capture generations and pinned-token save admission share the expected token, dirty ref and confirmation AtomRef.
import * as AtomRef from "effect/reactivity/AtomRef";
import {
	useCallback,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

import { isStudioWriteConflictFn } from "~studio/authoring-session/fn/isStudioWriteConflictFn";
import type { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

interface ConflictRequest {
	readonly resolveFn: (allow: boolean) => void;
}

export namespace useStudioDraftSession {
	export interface Confirmation {
		readonly cancelFn: () => void;
		readonly saveFn: () => void;
	}
	export interface Source<Token, Value> {
		readonly token: Token;
		readonly value: Value;
	}
	export type SaveResult<Value> =
		| {
				readonly saved: false;
		  }
		| {
				readonly saved: true;
				readonly value: Value;
		  };
	export interface SaveProps<Token, Value, Result> {
		readonly source: Source<Token, Value>;
		readonly canAdmitFn?: () => boolean;
		readonly readSourceFn: () => Promise<Source<Token, Value>>;
		readonly writeFn: (source: Source<Token, Value>) => Promise<Result>;
	}
	export interface Props<Token> {
		readonly identity: string;
		readonly token: Token;
		readonly dirty: boolean;
		readonly pending: boolean;
		readonly missing?: boolean;
	}
	export interface Output<Token> {
		readonly error?: unknown;
		readonly clearErrorFn: () => void;
		readonly confirmation?: Confirmation;
		readonly saveWithConfirmationFn: <Value, Result>(
			props: SaveProps<Token, Value, Result>,
		) => Promise<SaveResult<Result>>;
		readonly expectedTokenRef: {
			readonly current: Token;
		};
		readonly retainDraft: boolean;
		readonly canSave: boolean;
		readonly isDirtyFn: () => boolean;
		readonly captureFn: () => () => boolean;
		readonly resetFn: () => void;
		readonly settleFn: (token: Token) => void;
	}
}

/**
 * Owns draft retention, pinned write admission and UI settlement, never authored field values.
 *
 * Pristine forms follow published source; dirty or pending forms keep their values and original
 * write token. A revision conflict reads fresh source and asks Cancel / Save, and Save retries only
 * against that confirmed snapshot. Known deletion disables Save and keeps unsaved values; missing
 * identities are never recreated. Late completion from a discarded or replaced session never
 * clears a new draft or navigates.
 */
export const useStudioDraftSession = <Token>({
	identity,
	token,
	dirty,
	pending,
	missing = false,
}: useStudioDraftSession.Props<Token>): useStudioDraftSession.Output<Token> => {
	const expectedTokenRef = useRef(token);
	const sourceRef = useRef({
		token,
		missing,
	});
	sourceRef.current = {
		token,
		missing,
	};
	const dirtyRef = useRef(dirty);
	dirtyRef.current = dirty;
	const [error, setErrorFn] = useState<unknown>();
	const clearErrorFn = useCallback(() => setErrorFn(undefined), []);
	const [confirmationOwner] = useState(() =>
		AtomRef.make<ConflictRequest | undefined>(undefined),
	);
	const subscribeFn = useCallback(
		(notifyFn: () => void) => confirmationOwner.subscribe(notifyFn),
		[
			confirmationOwner,
		],
	);
	const readConfirmationFn = useCallback(
		() => confirmationOwner.value,
		[
			confirmationOwner,
		],
	);
	const request = useSyncExternalStore(subscribeFn, readConfirmationFn, readConfirmationFn);
	const savePendingRef = useRef(false);
	const decideFn = useCallback(
		(expected: ConflictRequest | undefined, allow: boolean) => {
			if (expected === undefined || confirmationOwner.value !== expected) return;
			confirmationOwner.set(undefined);
			expected.resolveFn(allow);
		},
		[
			confirmationOwner,
		],
	);
	const confirmation = useMemo<useStudioDraftSession.Confirmation | undefined>(
		() =>
			request === undefined
				? undefined
				: {
						cancelFn: () => decideFn(request, false),
						saveFn: () => decideFn(request, true),
					},
		[
			request,
			decideFn,
		],
	);
	const generationRef = useRef(0);
	const mountedRef = useRef(false);
	useLayoutEffect(() => {
		mountedRef.current = true;
		setErrorFn(undefined);
		expectedTokenRef.current = sourceRef.current.token;
		return () => {
			mountedRef.current = false;
			generationRef.current += 1;
			decideFn(confirmationOwner.value, false);
		};
	}, [
		identity,
		decideFn,
		confirmationOwner,
	]);
	useLayoutEffect(() => {
		if (missing) decideFn(confirmationOwner.value, false);
		if (!dirty && !pending && !missing) expectedTokenRef.current = token;
	}, [
		dirty,
		pending,
		missing,
		token,
		decideFn,
		confirmationOwner,
	]);
	const isDirtyFn = useCallback(() => dirtyRef.current, []);
	const captureFn = useCallback(() => {
		const generation = generationRef.current;
		return () => mountedRef.current && generationRef.current === generation;
	}, []);
	const resetFn = useCallback(() => {
		generationRef.current += 1;
		decideFn(confirmationOwner.value, false);
		setErrorFn(undefined);
		dirtyRef.current = false;
		expectedTokenRef.current = sourceRef.current.token;
	}, [
		decideFn,
		confirmationOwner,
	]);
	const settleFn = useCallback((acceptedToken: Token) => {
		dirtyRef.current = false;
		setErrorFn(undefined);
		expectedTokenRef.current = acceptedToken;
	}, []);
	const saveWithConfirmationFn = useCallback(
		async <Value, Result>({
			source: initialSource,
			canAdmitFn: canContinueFn,
			readSourceFn,
			writeFn,
		}: useStudioDraftSession.SaveProps<Token, Value, Result>): Promise<
			useStudioDraftSession.SaveResult<Result>
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One Save owns the retry token, confirmation and compare-and-swap write through settlement. Recheck draft admission after each await before starting new work.
		> => {
			if (savePendingRef.current)
				return {
					saved: false,
				};
			const isCurrentFn = captureFn();
			// User Save can retire during validation/conflict reads; an accepted write still settles.
			const canAdmitFn = () =>
				isCurrentFn() && !sourceRef.current.missing && (canContinueFn?.() ?? true);
			if (!canAdmitFn())
				return {
					saved: false,
				};
			savePendingRef.current = true;
			setErrorFn(undefined);
			let source = initialSource;
			let reread = !Object.is(source.token, expectedTokenRef.current);
			let rejected:
				| {
						readonly token: Token;
						readonly error: ProjectRepositoryError;
				  }
				| undefined;
			try {
				while (canAdmitFn()) {
					if (reread) {
						source = await readSourceFn();
						if (!canAdmitFn())
							return {
								saved: false,
							};
						if (rejected !== undefined && Object.is(source.token, rejected.token))
							throw rejected.error;
						const confirmed = await new Promise<boolean>((resolveFn) => {
							confirmationOwner.set({
								resolveFn,
							});
						});
						if (!confirmed || !canAdmitFn())
							return {
								saved: false,
							};
					}
					try {
						// Confirmation admits only this snapshot's token; repository CAS still owns the race.
						const value = await writeFn(source);
						return isCurrentFn()
							? {
									saved: true,
									value,
								}
							: {
									saved: false,
								};
					} catch (error) {
						if (!isCurrentFn())
							return {
								saved: false,
							};
						if (!isStudioWriteConflictFn(error)) throw error;
						rejected = {
							token: source.token,
							error,
						};
						reread = true;
					}
				}
				return {
					saved: false,
				};
			} catch (cause) {
				if (isCurrentFn()) setErrorFn(cause);
				throw cause;
			} finally {
				savePendingRef.current = false;
			}
		},
		[
			captureFn,
			confirmationOwner,
		],
	);
	return {
		error,
		clearErrorFn,
		confirmation,
		saveWithConfirmationFn,
		expectedTokenRef,
		retainDraft: dirty || pending,
		canSave: !missing,
		isDirtyFn,
		captureFn,
		resetFn,
		settleFn,
	};
};
