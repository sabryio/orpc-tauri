/**
 * @module
 *
 * TauriLink - Type-safe oRPC link for Tauri applications.
 *
 * This module provides the main TauriLink class for bridging TypeScript and Rust
 * via Tauri IPC, with support for both unary calls and dual streaming modes
 * (event-based SSE and native Tauri channels).
 *
 * @example
 * ```typescript
 * import { TauriLink } from "@sabryio/orpc-tauri/link";
 * import { contract } from "./contract.ts";
 *
 * const link = new TauriLink(contract);
 * const client = createORPCClient(link);
 * ```
 */

// Typed errors
export {
  AbortError,
  type CallError,
  ContractValidationError,
  MissingCommandMetadataError,
  ProcedureNotFoundError,
  StreamError,
  TauriInvokeError,
  TauriListenError,
  TimeoutError,
  ValidationError,
} from "./errors.ts";
// Link module - TauriLink class and related types
export { TauriLink } from "./public-api.ts";
export type { RustResourceHandle } from "./resource-handle.ts";
// Rust resource handles (Tauri Resource protocol)
export { asResourceHandle } from "./resource-handle.ts";
// Invoker utilities
export type { InvokeFn } from "./services/invoker.ts";
export type { SimpleLogger } from "./services/logger.ts";
// Logger utilities
export { ConsoleLogger, NoopLogger } from "./services/logger.ts";
export { closeResource, RESOURCE_CLOSE_COMMAND } from "./services/resource.ts";
export type {
  EventNameStrategy,
  StreamEventNames,
} from "./streaming/event-name-strategy.ts";
// Event name strategy
export { DefaultEventNameStrategy } from "./streaming/event-name-strategy.ts";
export { HANDLE_PREFIX, parseHandleEnvelope } from "./streaming/handle.ts";
export { PROGRESS_PREFIX } from "./streaming/progress.ts";
// Transfer progress (channel streams)
export type {
  ChannelProgressConfig,
  ProgressInfo,
} from "./streaming/progress-types.ts";
// SSE types
export type { EventMeta, SseEvent } from "./streaming/sse-types.ts";
export { EVENT_META_SYMBOL } from "./streaming/sse-types.ts";
// Core types
export type {
  CallOptions,
  Contract,
  DuplexOptions,
  DuplexSession,
  StreamEvent,
  TauriErrorPayload,
  TauriCancelConfig,
  TauriLinkOptions,
} from "./types.ts";
