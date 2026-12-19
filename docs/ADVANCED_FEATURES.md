# Advanced features

The conventions the link and the demo share. Each one is a wire contract between
TypeScript and Rust, so both sides have to agree on it.

## Raw binary channels (`tauri.binary` convention)

A Rust command can send bytes without JSON inflation by taking
`on_event: Channel<InvokeResponseBody>` and sending `InvokeResponseBody::Raw(bytes)`.
The link delivers those to the consumer as `ArrayBuffer` and keeps parsing JSON
control envelopes (`flush`, `progress:`, `handle:`, `done`) from the same channel.
See `apps/web/src-tauri/src/commands/raw_file.rs`.

## Resource handles (`tauri.resource()`)

A command that owns a cancellable task registers it in Tauri's resource table and
announces the id once, as a data-less `handle:<rid>` comment envelope. The link
swallows the envelope and, on an abnormal stream exit (break, abort, failure),
closes the resource — which runs the Rust `Resource::close` hook. Normal
completion never closes: the Rust side owns its own lifecycle.

## Cancelling a stream with no resource (`tauri.cancel("<command>")`)

A plain `#[tauri::command]` has no rid to close. Declaring
`tauri.cancel("my_cancel")` makes the link invoke that Rust command on an
abnormal exit, with the same request the stream was started with (the `{ input }`
courier plus `context`, never the `Channel`). The Rust command is yours to write:
it needs to find the task and stop it.

## Progress (`progress:<read>/<total>`)

Data-less comment envelopes. They fire `onProgress` and are never yielded as
payload, so they cannot break the consumer's schema. A malformed envelope is
ignored rather than thrown. Rename the prefix or supply a parser per procedure
with `tauri.channel(id, { prefix, parser })`.

## Duplex sessions (`link.duplex`)

A streaming command that announces a `handle:<rid>` plus a unary command that
takes `{ handle: { rid }, ... }` gives you a full-duplex session: iterate for
Rust to JS, `.send()` for JS to Rust. The rid never reaches consumer code, and
`break` (or an aborted signal) closes the rid.

## Streaming without a resource

Listen-mode streams (and channel streams that announce no handle) stop at the
client when the consumer leaves. Declare `tauri.timeout(...)` so a Rust task that
dies without sending `done` fails the iterator instead of leaving it waiting.
