import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useStreamAbort } from "./use-stream-abort";

function Probe({ onSignal }: { onSignal: (signal: AbortSignal) => void }) {
	const nextSignal = useStreamAbort();

	return (
		<button type="button" onClick={() => onSignal(nextSignal())}>
			start
		</button>
	);
}

describe("useStreamAbort", () => {
	it("aborts the live stream when the component unmounts", () => {
		let signal: AbortSignal | undefined;
		const { unmount } = render(<Probe onSignal={(s) => (signal = s)} />);

		screen.getByRole("button", { name: "start" }).click();
		expect(signal?.aborted).toBe(false);

		unmount();

		expect(signal?.aborted).toBe(true);
	});

	it("aborts the previous stream when a new one starts", () => {
		const signals: AbortSignal[] = [];
		render(<Probe onSignal={(s) => signals.push(s)} />);
		const button = screen.getByRole("button", { name: "start" });

		button.click();
		button.click();

		expect(signals).toHaveLength(2);
		expect(signals[0]?.aborted).toBe(true);
		expect(signals[1]?.aborted).toBe(false);
	});
});
