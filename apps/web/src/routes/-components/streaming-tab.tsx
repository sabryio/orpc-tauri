import { consumeAsyncIterator, getEventMeta } from "@orpc/client";
import { Button } from "@orpc-tauri/ui/components/button";
import { Card } from "@orpc-tauri/ui/components/card";
import { ScrollArea } from "@orpc-tauri/ui/components/scroll-area";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@orpc-tauri/ui/components/tabs";
import { Play, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CodeBlock } from "@/components/code-block";
import { useStreamAbort } from "@/hooks/use-stream-abort";
import { useStreamEvents } from "@/hooks/use-stream-events";
import { client } from "@/rpc";
import type { AppEvent } from "@/rpc/contract";
import { EventCard } from "./event-card";

const STREAM_HOOK_CODE = `// Custom hook pattern
const stream = useStreamEvents<EventType>();

stream.startStream(
  () => client.stream.stream_events(undefined, {
    signal: new AbortController().signal,
  }),
  "Stream completed!",
);

// Access events
stream.events.map(event => ...)
stream.isStreaming // boolean`;

const ASYNC_ITERATOR_CODE = `// Direct async iterator consumption
const cancel = consumeAsyncIterator(
  client.stream.stream_events(),
  {
    onEvent: (event) => {
      const meta = getEventMeta(event);
      setEvents(prev => [...prev, event]);
    },
    onError: (err) => toast.error("Failed"),
    onSuccess: () => toast.success("Done"),
    onFinish: () => setCancelled(true),
  }
);

// Cancel anytime
cancel();`;

const CHANNEL_CODE = `// Tauri Channel transport (no race condition)
const channelStream = useStreamEvents();

channelStream.startStream(
  () => client.stream.stream_events_channel(undefined, {
    signal: new AbortController().signal,
  }),
  "Channel completed!",
);`;

type StreamEventWithMeta = AppEvent & {
	id?: string;
	retry?: number;
};

export function StreamingTab() {
	const stream = useStreamEvents<AppEvent>();
	const channelStream = useStreamEvents<AppEvent>();

	const [asyncEvents, setAsyncEvents] = useState<StreamEventWithMeta[]>([]);
	const [asyncStreaming, setAsyncStreaming] = useState(false);
	const [asyncError, setAsyncError] = useState<string | null>(null);
	const [asyncFinished, setAsyncFinished] = useState(false);
	const cancelRef = useRef<(() => void) | null>(null);
	// One controller for every stream this tab starts: a new stream aborts the
	// previous one and unmounting aborts whatever is live. Without this the demo
	// leaks a stream per click and its own X button cannot stop it.
	const nextSignal = useStreamAbort();

	const handleStartEmitListen = () =>
		stream.startStream(
			() =>
				client.stream.stream_events(undefined, {
					signal: nextSignal(),
				}),
			"Stream completed!",
		);

	const handleStartChannel = () =>
		channelStream.startStream(
			() =>
				client.stream.stream_events_channel(undefined, {
					signal: nextSignal(),
				}),
			"Channel stream completed!",
		);

	const handleStartAsync = () => {
		setAsyncStreaming(true);
		setAsyncEvents([]);
		setAsyncError(null);
		setAsyncFinished(false);

		const signal = nextSignal();
		const cancel = consumeAsyncIterator(
			client.stream.stream_events(undefined, { signal }),
			{
				onEvent: (event: AppEvent) => {
					const meta = getEventMeta(event);
					setAsyncEvents((prev) => [
						...prev,
						{ ...event, id: meta?.id, retry: meta?.retry },
					]);
				},
				onError: (err) => {
					setAsyncError(String(err));
					setAsyncStreaming(false);
					toast.error("Async stream failed");
				},
				onSuccess: () => {
					setAsyncStreaming(false);
					toast.success("Async stream completed!");
				},
				onFinish: () => {
					setAsyncFinished(true);
					setAsyncStreaming(false);
					cancelRef.current = null;
				},
			},
		);

		cancelRef.current = cancel;
	};

	const handleCancelAsync = () => {
		if (cancelRef.current) {
			cancelRef.current();
			toast.info("Stream cancelled");
		}
	};

	const emitListenEvents = stream.events;
	const isEmitListenStreaming = stream.isStreaming;
	const channelEvents = channelStream.events;
	const isChannelStreaming = channelStream.isStreaming;
	return (
		<div className="flex h-full flex-col">
			<div className="mb-4 grid flex-none grid-cols-3 gap-3">
				<CodeBlock title="Stream Hook Pattern" code={STREAM_HOOK_CODE} />
				<CodeBlock title="Async Iterator" code={ASYNC_ITERATOR_CODE} />
				<CodeBlock title="Channel Transport" code={CHANNEL_CODE} />
			</div>

			<Tabs defaultValue="emit-listen" className="flex min-h-0 flex-1 flex-col">
				<TabsList className="bg-card border-primary/30 mb-4 flex-none border">
					<TabsTrigger
						value="emit-listen"
						className="data-[state=active]:bg-primary/20 data-[state=active]:text-primary"
					>
						Emit-Listen
					</TabsTrigger>
					<TabsTrigger
						value="channel"
						className="data-[state=active]:bg-primary/20 data-[state=active]:text-primary"
					>
						Channel
					</TabsTrigger>
					<TabsTrigger
						value="async-iterator"
						className="data-[state=active]:bg-primary/20 data-[state=active]:text-primary"
					>
						Async Iterator
					</TabsTrigger>
				</TabsList>

				<TabsContent
					value="emit-listen"
					className="flex min-h-0 flex-1 flex-col"
				>
					<Card className="border-primary/30 bg-card flex min-h-0 flex-1 flex-col p-6">
						<div className="mb-4 flex flex-none items-center justify-between">
							<h3 className="text-primary text-sm font-semibold">
								Emit-Listen Transport
							</h3>
							<Button
								onClick={handleStartEmitListen}
								disabled={isEmitListenStreaming}
								className="glow-hover"
							>
								<Play className="mr-2 h-4 w-4" />
								{isEmitListenStreaming ? "Streaming..." : "Start Stream"}
							</Button>
						</div>
						{emitListenEvents.length > 0 && (
							<ScrollArea className="min-h-0 flex-1">
								<div className="space-y-2">
									{emitListenEvents.map((event, index) => (
										<EventCard key={index} event={event} index={index} />
									))}
								</div>
							</ScrollArea>
						)}
					</Card>
				</TabsContent>

				<TabsContent value="channel" className="flex min-h-0 flex-1 flex-col">
					<Card className="border-primary/30 bg-card flex min-h-0 flex-1 flex-col p-6">
						<div className="mb-4 flex flex-none items-center justify-between">
							<h3 className="text-primary text-sm font-semibold">
								Channel Transport (Tauri Native)
							</h3>
							<Button
								onClick={handleStartChannel}
								disabled={isChannelStreaming}
								className="glow-hover"
							>
								<Play className="mr-2 h-4 w-4" />
								{isChannelStreaming ? "Streaming..." : "Start Stream"}
							</Button>
						</div>
						{channelEvents.length > 0 && (
							<ScrollArea className="min-h-0 flex-1">
								<div className="space-y-2">
									{channelEvents.map((event, index) => (
										<EventCard key={index} event={event} index={index} />
									))}
								</div>
							</ScrollArea>
						)}
					</Card>
				</TabsContent>

				<TabsContent
					value="async-iterator"
					className="flex min-h-0 flex-1 flex-col"
				>
					<Card className="border-primary/30 bg-card flex min-h-0 flex-1 flex-col p-6">
						<div className="mb-4 flex flex-none items-center justify-between">
							<h3 className="text-primary text-sm font-semibold">
								Async Iterator Pattern
							</h3>
							<div className="flex gap-2">
								<Button
									onClick={handleStartAsync}
									disabled={asyncStreaming}
									className="glow-hover"
								>
									<Play className="mr-2 h-4 w-4" />
									{asyncStreaming ? "Streaming..." : "Start"}
								</Button>
								{asyncStreaming && (
									<Button onClick={handleCancelAsync} variant="destructive">
										<X className="mr-2 h-4 w-4" />
										Cancel
									</Button>
								)}
							</div>
						</div>
						<div className="flex-none space-y-4">
							{asyncError && (
								<div className="bg-destructive/10 border-destructive/50 rounded border p-3 text-sm">
									<strong>Error:</strong> {asyncError}
								</div>
							)}
							{asyncFinished && !asyncStreaming && (
								<div className="bg-success/10 border-success/50 rounded border p-3 text-sm">
									Stream finished
								</div>
							)}
						</div>
						{asyncEvents.length > 0 && (
							<ScrollArea className="mt-4 min-h-0 flex-1">
								<div className="space-y-2">
									{asyncEvents.map((event, index) => (
										<EventCard key={index} event={event} index={index} />
									))}
								</div>
							</ScrollArea>
						)}
					</Card>
				</TabsContent>
			</Tabs>
		</div>
	);
}
