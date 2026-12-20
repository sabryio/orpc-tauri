import { isDefinedError, ORPCError } from "@orpc/client";
import { Button } from "@orpc-tauri/ui/components/button";
import { Card } from "@orpc-tauri/ui/components/card";
import { Input } from "@orpc-tauri/ui/components/input";
import { Label } from "@orpc-tauri/ui/components/label";
import { ScrollArea } from "@orpc-tauri/ui/components/scroll-area";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	BellRing,
	CheckCircle2,
	FileText,
	FolderOpen,
	HelpCircle,
	MessageSquare,
	Save,
	ShieldCheck,
	XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { orpc } from "@/rpc";
import type { FileStat } from "@/rpc/contract";

type DialogResult = string | { Custom: string } | null;

interface NotifyLogEntry {
	command: string;
	at: string;
}

/**
 * Plugin-as-procedure demo — the contract routes at the Tauri plugin's own
 * IPC namespace (`plugin:notification|*` via `tauri.command(...)`); no
 * custom Rust command in between. The input courier is the plugin's own
 * parameter name (`options`), and the capability JSON stays the source of
 * truth for grants.
 */
export function PluginTab() {
	const [permission, setPermission] = useState<boolean | null | undefined>(
		undefined, // undefined = not checked yet
	);
	const [title, setTitle] = useState("Sync complete");
	const [body, setBody] = useState("Cold archive upload finished in 12m 40s");
	const [log, setLog] = useState<NotifyLogEntry[]>([]);
	const [port, setPort] = useState("4180");
	const [portTaken, setPortTaken] = useState<boolean | null>(null);
	const [freePort, setFreePort] = useState<number | null>(null);

	const [fsPath, setFsPath] = useState("$APPDATA/orpc-test/notes.txt");
	const [fsExists, setFsExists] = useState<boolean | null>(null);
	const [fileStat, setFileStat] = useState<FileStat | null>(null);
	const [fileText, setFileText] = useState<string | null>(null);
	const [savePath, setSavePath] = useState<string | null>(null);
	const [dialogMessage, setDialogMessage] = useState("Ship the fs demo?");
	const [dialogResult, setDialogResult] = useState<DialogResult>(null);

	const checkPermission = useMutation(
		orpc.desktop.desktop_is_permission_granted.mutationOptions({
			onSuccess: (granted) => {
				setPermission(granted);
			},
			onError: (error) => {
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Permission check failed: [${error.code}] ${error.message}`
						: "Permission check failed",
				);
				setPermission(null);
			},
		}),
	);

	const notify = useMutation(
		orpc.desktop.desktop_notify.mutationOptions({
			onSuccess: () => {
				setLog((prev) => [
					{
						command: "plugin:notification|notify",
						at: new Date().toLocaleTimeString(),
					},
					...prev,
				]);
			},
			onError: (error) => {
				// Permission errors surface with their ACL message — the same
				// loud path as `plugin:resources|close`.
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Notify failed: [${error.code}] ${error.message}`
						: "Notify failed",
				);
			},
		}),
	);

	// ---------------------------------------------------------------------------
	// Network — plugin:network|* (same zero-cost routing; this plugin's
	// `Result<T, String>` errors still land as ORPCError messages).
	// ---------------------------------------------------------------------------

	const interfaces = useQuery(
		orpc.network.get_non_empty_interfaces.queryOptions(),
	);
	const localNetworks = useQuery(
		orpc.network.non_localhost_networks.queryOptions(),
	);

	const checkPort = useMutation(
		orpc.network.is_port_taken.mutationOptions({
			onSuccess: (taken) => {
				setPortTaken(taken);
			},
			onError: (error) => {
				setPortTaken(null);
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Port check failed: [${error.code}] ${error.message}`
						: "Port check failed",
				);
			},
		}),
	);

	const findFreePort = useMutation(
		orpc.network.find_available_port.mutationOptions({
			onSuccess: (found) => {
				setFreePort(found);
			},
			onError: (error) => {
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Port scan failed: [${error.code}] ${error.message}`
						: "Port scan failed",
				);
			},
		}),
	);

	// ---------------------------------------------------------------------------
	// Filesystem — plugin:fs|* (read slice; token paths resolve against the
	// fs scope, picked paths carry the runtime grant the dialog gave them).
	// ---------------------------------------------------------------------------

	const resetFsResults = () => {
		setFsExists(null);
		setFileStat(null);
		setFileText(null);
	};

	const checkFsExists = useMutation(
		orpc.fs.exists.mutationOptions({
			onSuccess: (exists) => {
				setFsExists(exists);
			},
			onError: (error) => {
				setFsExists(null);
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Exists failed: [${error.code}] ${error.message}`
						: "Exists failed",
				);
			},
		}),
	);

	const statFile = useMutation(
		orpc.fs.stat.mutationOptions({
			onSuccess: (stat) => {
				setFileStat(stat);
			},
			onError: (error) => {
				setFileStat(null);
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Stat failed: [${error.code}] ${error.message}`
						: "Stat failed",
				);
			},
		}),
	);

	const readTextFile = useMutation(
		orpc.fs.read_text_file.mutationOptions({
			// Raw IPC body — the wire value is bytes, so decoding lives here.
			onSuccess: (buffer) => {
				setFileText(new TextDecoder().decode(buffer));
			},
			onError: (error) => {
				setFileText(null);
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Read failed: [${error.code}] ${error.message}`
						: "Read failed",
				);
			},
		}),
	);

	// ---------------------------------------------------------------------------
	// Dialog — plugin:dialog|open/save/message (`ask` is message with buttons).
	// ---------------------------------------------------------------------------

	const pickFile = useMutation(
		orpc.dialog.open.mutationOptions({
			onSuccess: (picked) => {
				if (picked) {
					setFsPath(picked);
					resetFsResults();
				}
			},
			onError: (error) => {
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Open dialog failed: [${error.code}] ${error.message}`
						: "Open dialog failed",
				);
			},
		}),
	);

	const pickSavePath = useMutation(
		orpc.dialog.save.mutationOptions({
			onSuccess: (chosen) => {
				setSavePath(chosen);
			},
			onError: (error) => {
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Save dialog failed: [${error.code}] ${error.message}`
						: "Save dialog failed",
				);
			},
		}),
	);

	const showMessage = useMutation(
		orpc.dialog.message.mutationOptions({
			onSuccess: (result) => {
				setDialogResult(result);
			},
			onError: (error) => {
				toast.error(
					isDefinedError(error) || error instanceof ORPCError
						? `Message dialog failed: [${error.code}] ${error.message}`
						: "Message dialog failed",
				);
			},
		}),
	);

	const parsedPort = Number.parseInt(port, 10);

	return (
		<ScrollArea className="h-full">
			<div className="flex min-h-full flex-col gap-6">
				<Card className="border-primary/30 bg-card p-6">
					<div className="mb-3 flex items-center justify-between">
						<h3 className="text-primary text-sm font-semibold">
							Plugin-as-procedure — tauri.command("plugin:notification|…")
						</h3>
						<span className="text-muted-foreground font-mono text-xs">
							no custom Rust command
						</span>
					</div>

					<p className="text-muted-foreground mb-4 text-xs">
						The contract routes these procedures straight at the Tauri
						notification plugin&apos;s IPC namespace — they are typed RPC calls
						like every other procedure. This is{" "}
						<code>plugin:notification|is_permission_granted</code> and{" "}
						<code>plugin:notification|notify</code>, invoked verbatim; the{" "}
						<code>options</code> input key is the plugin&apos;s own parameter
						name, and <code>notification:default</code> in the capabilities JSON
						holds the grant.
					</p>

					<div className="mb-6 flex items-center gap-3">
						<Button
							variant="outline"
							className="gap-2"
							onClick={() => checkPermission.mutate()}
							disabled={checkPermission.isPending}
						>
							<ShieldCheck className="h-4 w-4" />
							Check permission
						</Button>
						{permission !== undefined && (
							<span className="flex items-center gap-2 text-sm">
								{permission === true ? (
									<>
										<CheckCircle2 className="text-success h-4 w-4" />
										<span className="text-success">granted</span>
									</>
								) : permission === false ? (
									<>
										<XCircle className="text-destructive h-4 w-4" />
										<span className="text-destructive">denied</span>
									</>
								) : (
									<>
										<HelpCircle className="text-muted-foreground h-4 w-4" />
										<span className="text-muted-foreground">prompt (null)</span>
									</>
								)}
							</span>
						)}
					</div>

					<div className="mb-6 grid gap-3">
						<div className="grid gap-1.5">
							<Label
								className="text-muted-foreground text-xs"
								htmlFor="notify-title"
							>
								Title
							</Label>
							<Input
								id="notify-title"
								value={title}
								onChange={(e) => setTitle(e.target.value)}
								placeholder="Notification title"
								className="h-9"
							/>
						</div>
						<div className="grid gap-1.5">
							<Label
								htmlFor="notify-body"
								className="text-muted-foreground text-xs"
							>
								Body
							</Label>
							<Input
								id="notify-body"
								value={body}
								onChange={(e) => setBody(e.target.value)}
								placeholder="Notification body"
								className="h-9"
							/>
						</div>
						<div>
							<Button
								className="glow-hover"
								onClick={() =>
									notify.mutate({
										options: {
											title: title.trim() || "oRPC_Test",
											body: body.trim() || undefined,
										},
									})
								}
								disabled={notify.isPending}
							>
								<BellRing className="mr-2 h-4 w-4" />
								Show notification
							</Button>
						</div>
					</div>

					{log.length > 0 && (
						<div className="border-primary/20 bg-background/50 rounded border p-3">
							<p className="text-muted-foreground mb-2 font-mono text-[10px] tracking-wider uppercase">
								Invoked
							</p>
							<div className="space-y-1">
								{log.map((entry) => (
									<div
										key={`${entry.at}-${entry.command}`}
										className="flex items-center justify-between font-mono text-xs"
									>
										<span className="text-primary">{entry.command}</span>
										<span className="text-muted-foreground">{entry.at}</span>
									</div>
								))}
							</div>
						</div>
					)}
				</Card>

				<Card className="border-primary/30 bg-card p-6">
					<div className="mb-3 flex items-center justify-between">
						<h3 className="text-primary text-sm font-semibold">
							Network — plugin:network|*
						</h3>
						<button
							type="button"
							className="text-muted-foreground hover:text-primary font-mono text-xs"
							onClick={() => {
								interfaces.refetch();
								localNetworks.refetch();
							}}
						>
							refresh
						</button>
					</div>

					<p className="text-muted-foreground mb-4 text-xs">
						Another plugin, typed procedures only: local network chips come from{" "}
						<code>plugin:network|non_localhost_networks</code>, the interface
						table from <code>plugin:network|get_non_empty_interfaces</code>.
						Port tools pass the plugin&apos;s own <code>port</code> parameter —
						again no <code>input</code> courier.
					</p>

					{localNetworks.data && localNetworks.data.length > 0 ? (
						<div className="mb-4 flex flex-wrap gap-2">
							{localNetworks.data.map((net) => (
								<span
									key={`${net.addr}/${net.prefix}`}
									className="border-primary/30 bg-primary/10 text-primary rounded border px-2 py-1 font-mono text-xs"
								>
									{net.addr}/{net.prefix}
								</span>
							))}
						</div>
					) : (
						<p className="text-muted-foreground mb-4 text-xs">
							{localNetworks.isPending
								? "Loading local networks…"
								: "No routed local networks reported"}
						</p>
					)}

					<div className="border-primary/20 mb-4 overflow-hidden rounded border">
						{interfaces.isPending ? (
							<p className="text-muted-foreground p-3 text-xs">
								Loading interfaces…
							</p>
						) : interfaces.data?.length ? (
							<div className="divide-primary/10 divide-y">
								{interfaces.data.map((iface) => (
									<div
										key={`${iface.index}-${iface.name}`}
										className="flex items-center justify-between px-3 py-2 text-xs"
									>
										<div className="flex items-center gap-2">
											<span className="font-semibold">{iface.name}</span>
											{iface.mac_addr && (
												<span className="text-muted-foreground font-mono">
													{iface.mac_addr}
												</span>
											)}
										</div>
										<div className="text-muted-foreground flex gap-2 font-mono">
											{iface.v4_addrs.map((addr) => (
												<span key={addr.ip}>
													{addr.ip}
													{addr.prefix !== undefined ? `/${addr.prefix}` : ""}
												</span>
											))}
										</div>
									</div>
								))}
							</div>
						) : (
							<p className="text-muted-foreground p-3 text-xs">
								No interfaces with addresses
							</p>
						)}
					</div>

					<div className="flex items-center gap-2">
						<Input
							value={port}
							onChange={(e) => {
								setPort(e.target.value);
								setPortTaken(null);
							}}
							placeholder="port"
							className="h-9 max-w-32"
							inputMode="numeric"
						/>
						<Button
							variant="outline"
							className="shrink-0"
							onClick={() =>
								Number.isInteger(parsedPort) &&
								checkPort.mutate({ port: parsedPort })
							}
							disabled={
								checkPort.isPending ||
								!Number.isInteger(parsedPort) ||
								parsedPort < 0 ||
								parsedPort > 65535
							}
						>
							Is port taken?
						</Button>
						<span className="font-mono text-xs">
							{checkPort.isPending ? (
								"checking…"
							) : portTaken === true ? (
								<span className="text-destructive">taken</span>
							) : portTaken === false ? (
								<span className="text-success">free</span>
							) : null}
						</span>
						<Button
							className="glow-hover shrink-0"
							onClick={() => findFreePort.mutate()}
							disabled={findFreePort.isPending}
						>
							Find free port
						</Button>
						{freePort !== null && (
							<span className="text-primary font-mono text-xs">
								→ {freePort}
							</span>
						)}
					</div>
				</Card>

				<Card className="border-primary/30 bg-card p-6">
					<div className="mb-3 flex items-center justify-between">
						<h3 className="text-primary text-sm font-semibold">
							Filesystem — plugin:fs|*
						</h3>
						<span className="text-muted-foreground font-mono text-xs">
							read commands, token paths
						</span>
					</div>

					<p className="text-muted-foreground mb-4 text-xs">
						The fs plugin&apos;s own parameter names ride the call —{" "}
						<code>path</code>, again no <code>input</code> courier. Token paths
						like <code>$APPDATA/orpc-test/notes.txt</code> resolve against the
						fs scope (<code>fs:default</code> grants app directory reads), and a
						path picked through the dialog card carries the runtime read grant
						that pick gave it. The plugin&apos;s write commands speak a
						headers-plus-raw-body invoke protocol this link does not carry, so
						the typed slice stays read only. <code>read_text_file</code> returns
						the raw IPC body — an ArrayBuffer decoded here.
					</p>

					<div className="mb-4 grid gap-1.5">
						<Label htmlFor="fs-path" className="text-muted-foreground text-xs">
							Path (token or absolute)
						</Label>
						<Input
							id="fs-path"
							value={fsPath}
							onChange={(e) => {
								setFsPath(e.target.value);
								resetFsResults();
							}}
							placeholder="$APPDATA/orpc-test/notes.txt"
							className="h-9 font-mono"
						/>
					</div>

					<div className="mb-4 flex flex-wrap items-center gap-2">
						<Button
							variant="outline"
							className="shrink-0"
							onClick={() =>
								checkFsExists.mutate({ path: fsPath.trim() || fsPath })
							}
							disabled={checkFsExists.isPending || fsPath.trim().length === 0}
						>
							Exists?
						</Button>
						<span className="font-mono text-xs">
							{checkFsExists.isPending ? (
								"checking…"
							) : fsExists === true ? (
								<span className="text-success">exists</span>
							) : fsExists === false ? (
								<span className="text-destructive">missing</span>
							) : null}
						</span>
						<Button
							variant="outline"
							className="shrink-0"
							onClick={() => statFile.mutate({ path: fsPath.trim() || fsPath })}
							disabled={statFile.isPending || fsPath.trim().length === 0}
						>
							Stat
						</Button>
						<Button
							className="glow-hover shrink-0"
							onClick={() =>
								readTextFile.mutate({ path: fsPath.trim() || fsPath })
							}
							disabled={readTextFile.isPending || fsPath.trim().length === 0}
						>
							<FileText className="mr-2 h-4 w-4" />
							Read text
						</Button>
					</div>

					{fileStat && (
						<p className="text-muted-foreground mb-4 font-mono text-xs">
							{fileStat.isFile ? "file" : "directory"} · {fileStat.size} bytes ·{" "}
							{fileStat.readonly ? "read only" : "writable"}
							{typeof fileStat.mtime === "number"
								? ` · modified ${new Date(fileStat.mtime).toISOString()}`
								: ""}
						</p>
					)}

					{fileText !== null && (
						<div className="border-primary/20 bg-background/50 rounded border p-3">
							<p className="text-muted-foreground mb-2 font-mono text-[10px] tracking-wider uppercase">
								Decoded contents (first 512 bytes)
							</p>
							<pre className="max-h-40 overflow-auto font-mono text-xs whitespace-pre-wrap">
								{fileText.slice(0, 512) || "(empty file)"}
							</pre>
						</div>
					)}
				</Card>

				<Card className="border-primary/30 bg-card p-6">
					<div className="mb-3 flex items-center justify-between">
						<h3 className="text-primary text-sm font-semibold">
							Dialog — plugin:dialog|*
						</h3>
						<span className="text-muted-foreground font-mono text-xs">
							open · save · message
						</span>
					</div>

					<p className="text-muted-foreground mb-4 text-xs">
						The dialog plugin registers exactly three IPC commands.{" "}
						<code>open</code> and <code>save</code> take the plugin&apos;s{" "}
						<code>options</code> courier (filters, title, default path), while{" "}
						<code>message</code> takes flat parameters — <code>message</code>,{" "}
						<code>title</code>, <code>kind</code>, <code>buttons</code>. The
						plugin&apos;s <code>ask</code> guest helper is a message round-trip
						with <code>YesNo</code> buttons, so that pattern lives here too; the
						result variant names ("Yes", "No",{" "}
						<code>{"{ Custom: label }"}</code>) come back typed. An{" "}
						<code>open</code> pick feeds the fs card&apos;s path input and
						grants that file read scope for the session.
					</p>

					<div className="mb-4 flex flex-wrap items-center gap-2">
						<Button
							variant="outline"
							className="shrink-0"
							onClick={() =>
								pickFile.mutate({
									options: {
										title: "Pick a file to inspect",
										filters: [
											{ name: "Text", extensions: ["txt", "md", "json"] },
										],
									},
								})
							}
							disabled={pickFile.isPending}
						>
							<FolderOpen className="mr-2 h-4 w-4" />
							Pick file
						</Button>
						<Button
							variant="outline"
							className="shrink-0"
							onClick={() =>
								pickSavePath.mutate({
									options: {
										title: "Choose a destination",
										filters: [{ name: "Text", extensions: ["txt"] }],
									},
								})
							}
							disabled={pickSavePath.isPending}
						>
							<Save className="mr-2 h-4 w-4" />
							Save path
						</Button>
						{savePath !== null && (
							<span className="text-primary font-mono text-xs">
								→ {savePath ?? "(cancelled)"}
							</span>
						)}
					</div>

					<div className="mb-4 grid gap-3">
						<div className="grid gap-1.5">
							<Label
								htmlFor="dialog-message"
								className="text-muted-foreground text-xs"
							>
								Message text
							</Label>
							<Input
								id="dialog-message"
								value={dialogMessage}
								onChange={(e) => setDialogMessage(e.target.value)}
								placeholder="Message shown in the native dialog"
								className="h-9"
							/>
						</div>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<Button
							variant="outline"
							className="shrink-0"
							onClick={() =>
								showMessage.mutate({ message: dialogMessage.trim() || "…" })
							}
							disabled={
								showMessage.isPending || dialogMessage.trim().length === 0
							}
						>
							<MessageSquare className="mr-2 h-4 w-4" />
							Show message
						</Button>
						<Button
							className="glow-hover shrink-0"
							onClick={() =>
								showMessage.mutate({
									message: dialogMessage.trim() || "…",
									buttons: "YesNo",
								})
							}
							disabled={
								showMessage.isPending || dialogMessage.trim().length === 0
							}
						>
							Ask Yes/No
						</Button>
						{dialogResult !== null && (
							<span className="text-primary font-mono text-xs">
								→{" "}
								{typeof dialogResult === "string"
									? dialogResult
									: dialogResult.Custom}
							</span>
						)}
					</div>
				</Card>
			</div>
		</ScrollArea>
	);
}
