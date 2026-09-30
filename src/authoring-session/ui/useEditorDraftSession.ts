import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { isEditorWriteConflictFn } from "~/authoring-session/fn/isEditorWriteConflictFn";
import type { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

export namespace useEditorDraftSession {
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

/** Owns draft retention, pinned write admission and UI settlement, never authored field values. */
export const useEditorDraftSession = <Token>({
	identity,
	token,
	dirty,
	pending,
	missing = false,
}: useEditorDraftSession.Props<Token>): useEditorDraftSession.Output<Token> => {
	const expectedTokenRef = useRef(token);
	const latestTokenRef = useRef(token);
	latestTokenRef.current = token;
	const dirtyRef = useRef(dirty);
	dirtyRef.current = dirty;
	const [error, setErrorFn] = useState<unknown>();
	const clearErrorFn = useCallback(() => setErrorFn(undefined), []);
	const [confirmation, setConfirmationFn] = useState<useEditorDraftSession.Confirmation>();
	const confirmationRef = useRef<
		| {
				readonly resolveFn: (allow: boolean) => void;
		  }
		| undefined
	>(undefined);
	const savePendingRef = useRef(false);
	const decideFn = useCallback((allow: boolean) => {
		const request = confirmationRef.current;
		confirmationRef.current = undefined;
		setConfirmationFn(undefined);
		request?.resolveFn(allow);
	}, []);
	const generationRef = useRef(0);
	const mountedRef = useRef(false);
	useLayoutEffect(() => {
		mountedRef.current = true;
		setConfirmationFn(undefined);
		setErrorFn(undefined);
		expectedTokenRef.current = latestTokenRef.current;
		return () => {
			mountedRef.current = false;
			generationRef.current += 1;
			confirmationRef.current?.resolveFn(false);
			confirmationRef.current = undefined;
		};
	}, [
		identity,
	]);
	useLayoutEffect(() => {
		if (missing) decideFn(false);
		if (!dirty && !pending && !missing) expectedTokenRef.current = token;
	}, [
		dirty,
		pending,
		missing,
		token,
		decideFn,
	]);
	const isDirtyFn = useCallback(() => dirtyRef.current, []);
	const captureFn = useCallback(() => {
		const generation = generationRef.current;
		return () => mountedRef.current && generationRef.current === generation;
	}, []);
	const resetFn = useCallback(() => {
		generationRef.current += 1;
		decideFn(false);
		setErrorFn(undefined);
		dirtyRef.current = false;
		expectedTokenRef.current = latestTokenRef.current;
	}, [
		decideFn,
	]);
	const settleFn = useCallback((acceptedToken: Token) => {
		dirtyRef.current = false;
		setErrorFn(undefined);
		expectedTokenRef.current = acceptedToken;
	}, []);
	const saveWithConfirmationFn = useCallback(
		async <Value, Result>({
			source: initialSource,
			readSourceFn,
			writeFn,
		}: useEditorDraftSession.SaveProps<Token, Value, Result>): Promise<
			useEditorDraftSession.SaveResult<Result>
		> => {
			if (savePendingRef.current)
				return {
					saved: false,
				};
			const isCurrentFn = captureFn();
			if (!isCurrentFn())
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
				while (isCurrentFn()) {
					if (reread) {
						source = await readSourceFn();
						if (!isCurrentFn())
							return {
								saved: false,
							};
						if (rejected !== undefined && Object.is(source.token, rejected.token))
							throw rejected.error;
						const confirmed = await new Promise<boolean>((resolveFn) => {
							confirmationRef.current = {
								resolveFn,
							};
							setConfirmationFn({
								cancelFn: () => decideFn(false),
								saveFn: () => decideFn(true),
							});
						});
						if (!confirmed || !isCurrentFn())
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
						if (!isEditorWriteConflictFn(error)) throw error;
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
			decideFn,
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
