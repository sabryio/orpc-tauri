import { useCallback, useEffect, useRef } from "react";

/**
 * One AbortController for a component's streams, with the two behaviours a
 * demo of streaming needs and neither of which an inline
 * `new AbortController().signal` can give you: starting a new stream cancels
 * the previous one, and unmounting cancels whatever is live.
 *
 * Returns a function that hands back a fresh signal and keeps the controller.
 */
export function useStreamAbort() {
	const abortRef = useRef<AbortController | null>(null);

	const nextSignal = useCallback(() => {
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		return controller.signal;
	}, []);

	useEffect(() => () => abortRef.current?.abort(), []);

	return nextSignal;
}
