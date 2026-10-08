import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { useLayoutEffect, useRef, useState } from "react";

export namespace useCopyButtonController {
	export interface Props {
		readonly value: string;
	}

	export interface Output {
		readonly copied: boolean;
		readonly copyFn: () => Promise<void>;
		readonly error?: string;
	}
}

/** Owns clipboard feedback for one value; obsolete writes cannot settle into a successor. */
export const useCopyButtonController = ({
	value,
}: useCopyButtonController.Props): useCopyButtonController.Output => {
	const [copied, setCopiedFn] = useState(false);
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const requestRef = useRef(0);
	const timeoutRef = useRef<number>(undefined);

	useLayoutEffect(() => {
		setCopiedFn(false);
		setFailureFn(undefined);
		return () => {
			requestRef.current += 1;
			window.clearTimeout(timeoutRef.current);
		};
	}, [
		value,
	]);

	const copyFn = async () => {
		const request = ++requestRef.current;
		window.clearTimeout(timeoutRef.current);
		setCopiedFn(false);
		setFailureFn(undefined);
		const exit = await RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const clipboard = yield* Clipboard;
				yield* clipboard.writeTextFx(value);
			}),
		);
		if (request !== requestRef.current) return;
		if (Exit.isSuccess(exit)) {
			setCopiedFn(true);
			timeoutRef.current = window.setTimeout(() => setCopiedFn(false), 3_000);
		} else {
			setFailureFn(exit.cause);
		}
	};
	const exactFailure = failure === undefined ? Option.none() : readExactCauseFailureFn(failure);
	let error: string | undefined;
	if (Option.isSome(exactFailure)) {
		error =
			exactFailure.value instanceof Error
				? exactFailure.value.message
				: String(exactFailure.value);
	} else if (failure !== undefined) throw failure;

	return {
		copied,
		copyFn,
		error,
	};
};
