// Export TauriLink (Effect-based implementation with Promise facade)

// Export typed error classes for power users (optional advanced usage)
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
// Export metadata utilities
export { extractTauriMeta, tauri } from "./metadata.ts";
export { TauriLink } from "./public-api.ts";
export type { RustResourceHandle } from "./resource-handle.ts";
/**
 * Rust resource handles (Tauri Resource protocol). See `RustResourceHandle`
 * and the `tauri.resource()` metadata helper for lifecycle details.
 */
export { asResourceHandle } from "./resource-handle.ts";
export type { InvokeFn } from "./services/invoker.ts";
export type { SimpleLogger } from "./services/logger.ts";
// Export simple logger classes and type
export { ConsoleLogger, NoopLogger } from "./services/logger.ts";
export { closeResource, RESOURCE_CLOSE_COMMAND } from "./services/resource.ts";
export type {
  EventNameStrategy,
  StreamEventNames,
} from "./streaming/event-name-strategy.ts";
// Export event name strategy
export { DefaultEventNameStrategy } from "./streaming/event-name-strategy.ts";
export { HANDLE_PREFIX, parseHandleEnvelope } from "./streaming/handle.ts";
export { PROGRESS_PREFIX } from "./streaming/progress.ts";
export type {
  ChannelProgressConfig,
  ProgressInfo,
} from "./streaming/progress-types.ts";
export type { EventMeta, SseEvent } from "./streaming/sse-types.ts";
export { EVENT_META_SYMBOL } from "./streaming/sse-types.ts";
export type {
  CallOptions,
  Contract,
  DuplexOptions,
  DuplexSession,
  MetaPlugin,
  StreamEvent,
  TauriErrorPayload,
  TauriCancelConfig,
  TauriLinkOptions,
  TauriMeta,
  TauriTransportConfig,
} from "./types.ts";
