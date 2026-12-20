import { asyncIteratorObject, oc } from "@orpc/contract";
import { tauri } from "@sabryio/orpc-tauri";
import { z } from "zod";

const PlanetSchema = z.object({
	id: z.number().int(),
	name: z.string(),
	description: z.string().optional(),
});

// ============================================================================
// Resource Handles - Rust resource table refs (Tauri Resource protocol)
// ============================================================================

// Wire format is a plain `{ rid }` — matching `RustResourceHandle` from
// `orpc-tauri` (the brand there is compile-time only, never serialized).
const ResourceRefSchema = z.object({ rid: z.number().int().min(0) });
const ResourceHandleSchema = ResourceRefSchema;

// ============================================================================
// SSE Event Types - Discriminated Union matching Rust AppEvent enum
// ============================================================================

// Planet operation types
const PlanetOperationSchema = z.enum([
	"created",
	"updated",
	"deleted",
	"listed",
]);

// System status types
const SystemStatusSchema = z.enum(["healthy", "warning", "error"]);

// Discriminated union for all app events
const AppEventSchema = z.discriminatedUnion("type", [
	// Stream events
	z.object({
		type: z.literal("stream"),
		data: z.object({
			message: z.string(),
			count: z.number().int(),
		}),
	}),

	// Planet CRUD events
	z.object({
		type: z.literal("planet"),
		data: z.object({
			operation: PlanetOperationSchema,
			planet_id: z.number().int().optional(),
			planet_name: z.string().optional(),
			timestamp: z.number().int(),
		}),
	}),

	// System/health events
	z.object({
		type: z.literal("system"),
		data: z.object({
			status: SystemStatusSchema,
			message: z.string(),
		}),
	}),
]);

export type AppEvent = z.infer<typeof AppEventSchema>;

// Helper type extractors for type-safe event handling
export type StreamEvent = Extract<AppEvent, { type: "stream" }>;
export type PlanetEvent = Extract<AppEvent, { type: "planet" }>;
export type SystemEvent = Extract<AppEvent, { type: "system" }>;

// ============================================================================
// Domain Types - Ping
// ============================================================================

const PingResponseSchema = z.object({
	id: z.uuid(),
	message: z.string(),
});

// ============================================================================
// Domain Types - File Transfer
// ============================================================================

// Each download chunk arrives as a JSON byte array (Vec<u8> over IPC);
// transform into raw bytes for the consumer.
const FileChunkSchema = z
	.array(z.number())
	.transform((bytes) => new Uint8Array(bytes));

// ============================================================================
// Domain Types - Duplex Chat (link.duplex: rid + channel + unary)
// ============================================================================

const ChatMessageSchema = z.object({
	id: z.number().int(),
	/** `you` = JS sender echo, `rust` = the bot worker. */
	from: z.string(),
	text: z.string(),
});

export type ChatMessage = z.infer<typeof ChatMessageSchema>;

// ============================================================================
// Domain Types - Network (`plugin:network|*`, tauri-plugin-network)
// ============================================================================

// Mirrors `NetworkInterface` on the crate. Field names are already
// snake_case on the wire ("v4_addrs", "mac_addr") — the plugin serializes
// its own struct names, so no casing here either. Only the fields the UI
// renders are modeled.
const V4IfAddrSchema = z.object({
	ip: z.string(),
	broadcast: z.string().optional(),
	netmask: z.string().optional(),
	prefix: z.number().int().optional(),
});

const NetworkInterfaceSchema = z.object({
	name: z.string(),
	v4_addrs: z.array(V4IfAddrSchema),
	mac_addr: z.string().nullable().optional(),
	index: z.number().int(),
});

export type NetworkInterface = z.infer<typeof NetworkInterfaceSchema>;

// ============================================================================
// Domain Types - Filesystem (`plugin:fs|*`, tauri-plugin-fs)
// ============================================================================

// Mirrors `FileInfo` on the fs crate (camelCase serde). Only the fields the
// UI renders are modeled; platform-only stat fields ride along unknown.
const FileStatSchema = z.object({
	isFile: z.boolean(),
	isDirectory: z.boolean(),
	isSymlink: z.boolean(),
	size: z.number().int(),
	readonly: z.boolean(),
	mtime: z.number().int().nullable().optional(),
	atime: z.number().int().nullable().optional(),
	birthtime: z.number().int().nullable().optional(),
});

export type FileStat = z.infer<typeof FileStatSchema>;

// ============================================================================
// Domain Types - Dialog (`plugin:dialog|*`, tauri-plugin-dialog)
// ============================================================================

// Plugin dialog filter — `name` plus file extensions without dots.
const DialogFilterSchema = z.object({
	name: z.string().min(1),
	extensions: z.array(z.string().min(1)),
});

// ============================================================================
// Error Schemas
// ============================================================================

const StandardApiErrors = {
	NOT_FOUND: {},
	INTERNAL: {
		data: z.object({ msg: z.string() }),
	},
} as const;

// ============================================================================
// API Contract - Pure Tauri (No OpenAPI)
// ============================================================================
//
// Route keys are the Rust command names (snake_case, verbatim). The link
// derives the command from the last route segment, so `tauri.command(...)`
// meta is only needed as an explicit override.

export const contract = {
	ping: {
		ping: oc.input(z.void()).output(PingResponseSchema),
	},
	planet: {
		delete_planet: oc
			.input(z.object({ input: z.object({ id: z.number().int() }) }))
			.output(z.void())
			.errors(StandardApiErrors),
		create_planet: oc
			.input(
				z.object({
					input: z.object({
						name: z.string(),
						description: z.string().optional(),
					}),
				}),
			)
			.output(PlanetSchema)
			.errors(StandardApiErrors),
		find_planet: oc
			.input(
				z.object({
					input: z.object({ id: z.number().int(), q: z.string().optional() }),
				}),
			)
			.output(PlanetSchema)
			.errors(StandardApiErrors),
		list_planets_paginated: oc
			.input(
				z.object({
					input: z.object({
						limit: z.number().int(),
						offset: z.number().int().optional(),
					}),
				}),
			)
			.output(
				z.object({
					items: z.array(PlanetSchema),
					next_page_param: z.number().int().optional(),
				}),
			)
			.errors(StandardApiErrors),
		list_planets: oc
			.input(z.void())
			.output(z.array(PlanetSchema))
			.errors(StandardApiErrors),
	},
	stream: {
		stream_events: oc
			.meta(
				tauri.listen(), // Event-based streaming (SSE-style) — frontend listens
			)
			.input(z.void())
			.output(asyncIteratorObject(AppEventSchema)),
		stream_events_channel: oc
			.meta(
				tauri.channel("on_event"), // Rust command param, verbatim — normalized over IPC
			)
			.input(z.void())
			.output(asyncIteratorObject(AppEventSchema)),
	},
	file: {
		upload_file: oc
			.input(
				z.object({
					input: z.object({
						content: z.instanceof(Uint8Array), // Raw bytes
						filename: z.string(),
					}),
				}),
			)
			.output(
				z.object({
					success: z.boolean(),
					size: z.number().int(),
					filename: z.string(),
					mime_type: z.string().optional(),
				}),
			)
			.errors(StandardApiErrors),
		download_file: oc
			.meta(
				tauri.channel("on_event"), // Rust command param, verbatim — normalized over IPC
				// No `tauri.resource()` here: `download_file` never announces a
				// `handle:<rid>`, so claiming a resource-backed stream would promise a
				// cancellation the Rust side cannot honour. A command that runs longer
				// than this demo should announce a handle, or declare
				// `tauri.cancel("<command>")` and implement that command.
			)
			.input(
				z.object({
					input: z.object({
						total_bytes: z.number().int().optional(), // Defaults to 256 KiB in Rust (capped at 2 MB)
					}),
				}),
			)
			.output(asyncIteratorObject(FileChunkSchema)),
	},
	resource: {
		db_open: oc
			.meta(tauri.resource())
			.input(z.object({ input: z.object({ path: z.string().min(1) }) }))
			.output(ResourceRefSchema)
			.errors(StandardApiErrors),
		db_query: oc
			.meta(tauri.resource())
			.input(
				z.object({
					input: z.object({
						handle: ResourceHandleSchema,
						sql: z.string().min(1),
					}),
				}),
			)
			.output(z.array(PlanetSchema))
			.errors(StandardApiErrors),
		db_close: oc
			.input(z.object({ input: z.object({ handle: ResourceHandleSchema }) }))
			.output(z.void())
			.errors(StandardApiErrors),
		resource_file_download: oc
			.meta(
				tauri.channel("on_event"), // Rust command param, verbatim — normalized over IPC
				tauri.resource(), // handle:<rid> → JS-cancelable server-side transfer
			)
			.input(
				z.object({
					input: z.object({
						total_bytes: z.number().int().optional(), // Defaults to 256 KiB in Rust (capped at 2 MB)
					}),
				}),
			)
			.output(asyncIteratorObject(FileChunkSchema)),
	},

	// ============================================================================
	// Duplex Chat - link.duplex (rid + channel + unary = WebSockets)
	// ============================================================================
	//
	// The session is a Rust resource (`tokio::mpsc` inside); the rid is
	// announced as `handle:<rid>` and injected into the paired send command
	// by the link — the send payload excludes `handle` (link-owned field).

	chat: {
		chat_session: oc
			.meta(
				tauri.channel("on_event"), // Rust command param, verbatim — normalized over IPC
				tauri.resource(), // the session rid announced as handle:<rid>; autoClose on break/abort
			)
			.input(z.object({ input: z.object({ room: z.string().min(1) }) }))
			.output(asyncIteratorObject(ChatMessageSchema))
			.errors(StandardApiErrors),
		chat_session_send: oc
			.input(
				z.object({
					input: z.object({
						handle: ResourceHandleSchema, // injected by link.duplex from the captured rid
						text: z.string().max(2000),
					}),
				}),
			)
			.output(z.void())
			.errors(StandardApiErrors),
	},

	// ============================================================================
	// Raw Binary - `tauri.binary()` convention (ADVANCED_FEATURES.md item 1)
	// ============================================================================

	// Chunks arrive from the link as real ArrayBuffers — raw IPC bodies
	// (`Channel<InvokeResponseBody>`), NOT JSON byte arrays: the channel
	// transport yields the decoded raw message untouched and keeps parsing
	// JSON control envelopes (flush / progress / done).
	raw: {
		raw_download: oc
			.meta(tauri.channel("on_event"))
			.input(z.object({ input: z.object({ path: z.string().min(1) }) }))
			.output(asyncIteratorObject(z.instanceof(ArrayBuffer)))
			.errors(StandardApiErrors),
	},

	// ============================================================================
	// Plugin-as-procedure — zero-cost access to the Tauri plugin ecosystem
	// ============================================================================
	//
	// The meta override routes straight at the plugin's IPC namespace, so
	// existing plugin commands become typed contract procedures with NO
	// custom Rust command in between. The input courier is now the PLUGIN's
	// own parameter name (`options` for notification — the link passes args
	// verbatim), NOT our usual `input` wrapper. The capability JSON stays
	// the source of truth for grants (`notification:default` in
	// src-tauri/capabilities/default.json).

	desktop: {
		desktop_notify: oc
			.meta(tauri.command("plugin:notification|notify"))
			.input(
				z.object({
					options: z.object({
						title: z.string().min(1),
						body: z.string().optional(),
					}),
				}),
			)
			.output(z.void())
			.errors(StandardApiErrors),
		desktop_is_permission_granted: oc
			.meta(tauri.command("plugin:notification|is_permission_granted"))
			.input(z.void())
			// The plugin's native shape: `Some(true)`/`Some(false)`/`None`
			// (prompt states) — desktop always reports Some(true).
			.output(z.boolean().nullable())
			.errors(StandardApiErrors),
	},

	// ---------------------------------------------------------------------------
	// Network — tauri-plugin-network, same zero-cost routing. Errors are
	// `Result<T, String>` on this plugin: the link parses those rejection
	// strings into ORPCError messages like every other Tauri rejection.
	// ---------------------------------------------------------------------------

	network: {
		get_non_empty_interfaces: oc
			.meta(tauri.command("plugin:network|get_non_empty_interfaces"))
			.input(z.void())
			.output(z.array(NetworkInterfaceSchema))
			.errors(StandardApiErrors),
		non_localhost_networks: oc
			.meta(tauri.command("plugin:network|non_localhost_networks"))
			.input(z.void())
			// Ipv4NetworkSerialize on the crate: { addr, prefix } — the
			// local CIDRs the demo renders as chips.
			.output(z.array(z.object({ addr: z.string(), prefix: z.number().int() })))
			.errors(StandardApiErrors),
		find_available_port: oc
			.meta(tauri.command("plugin:network|find_available_port"))
			.input(z.void())
			.output(z.number().int())
			.errors(StandardApiErrors),
		is_port_taken: oc
			.meta(tauri.command("plugin:network|is_port_taken"))
			// The plugin's own parameter name (`port`), NOT the `input`
			// courier — same plugin-as-procedure rule as `options`.
			.input(z.object({ port: z.number().int().min(0).max(65535) }))
			.output(z.boolean())
			.errors(StandardApiErrors),
	},

	// ---------------------------------------------------------------------------
	// Filesystem — tauri-plugin-fs, same zero-cost routing. Read commands only:
	// the plugin's write commands (`write_text_file`, `write_file`) speak a
	// headers-plus-raw-body invoke protocol the link's `invoke` seam does not
	// carry, so the typed slice stays on the JSON-args commands (`path` is the
	// plugin's own parameter name — no `input` courier, like `port` above).
	// Token paths such as `$APPDATA/...` resolve against the fs scope; a file
	// picked through `dialog.open` is granted read scope at runtime by the
	// plugin itself, which is what makes reading an arbitrary picked file
	// legal under `fs:default`.
	// ---------------------------------------------------------------------------

	fs: {
		exists: oc
			.meta(tauri.command("plugin:fs|exists"))
			.input(z.object({ path: z.string().min(1) }))
			.output(z.boolean())
			.errors(StandardApiErrors),
		stat: oc
			.meta(tauri.command("plugin:fs|stat"))
			.input(z.object({ path: z.string().min(1) }))
			.output(FileStatSchema)
			.errors(StandardApiErrors),
		read_text_file: oc
			.meta(tauri.command("plugin:fs|read_text_file"))
			.input(z.object({ path: z.string().min(1) }))
			// Raw IPC body (`tauri::ipc::Response`) — the wire value is bytes, so
			// the schema types an ArrayBuffer and the callsite decodes with
			// TextDecoder; typing a decoded string here would lie at runtime.
			.output(z.instanceof(ArrayBuffer))
			.errors(StandardApiErrors),
	},

	// ---------------------------------------------------------------------------
	// Dialog — tauri-plugin-dialog. The plugin registers exactly three IPC
	// commands (`open`, `save`, `message`); its `ask`/`confirm` guest helpers
	// are message-plus-buttons round-trips, so the demo folds that pattern into
	// `message` with a `buttons` parameter instead of a second procedure — two
	// procedures sharing one effective command name would trip the link's
	// duplicate-command validation. Parameters are flat here: `title`,
	// `message`, `kind`, `buttons` ride top-level invoke keys, and only
	// `open`/`save` take the plugin's `options` courier.
	// ---------------------------------------------------------------------------

	dialog: {
		open: oc
			.meta(tauri.command("plugin:dialog|open"))
			.input(
				z.object({
					options: z.object({
						title: z.string().optional(),
						multiple: z.boolean().optional(),
						directory: z.boolean().optional(),
						defaultPath: z.string().optional(),
						filters: z.array(DialogFilterSchema).optional(),
					}),
				}),
			)
			// Single-file pick (`multiple`/`directory` unset): the chosen path or
			// null when cancelled. The pick itself grants the fs runtime scope
			// for that file — the fs card reads it back through `plugin:fs|*`.
			.output(z.string().nullable())
			.errors(StandardApiErrors),
		save: oc
			.meta(tauri.command("plugin:dialog|save"))
			.input(
				z.object({
					options: z.object({
						title: z.string().optional(),
						defaultPath: z.string().optional(),
						filters: z.array(DialogFilterSchema).optional(),
					}),
				}),
			)
			.output(z.string().nullable())
			.errors(StandardApiErrors),
		message: oc
			.meta(tauri.command("plugin:dialog|message"))
			.input(
				z.object({
					message: z.string().min(1),
					title: z.string().optional(),
					kind: z.enum(["info", "warning", "error"]).optional(),
					buttons: z.enum(["Ok", "OkCancel", "YesNo"]).optional(),
				}),
			)
			// Guest result shape: unit variants serialize as their variant name
			// ("Ok", "Cancel", "Yes", "No"); only Custom wraps its label.
			.output(z.union([z.string(), z.object({ Custom: z.string() })]))
			.errors(StandardApiErrors),
	},
} as const;

export type Contract = typeof contract;
