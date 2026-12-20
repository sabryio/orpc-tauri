import { createORPCClient } from "@orpc/client";
import type { RouterContractClient } from "@orpc/contract";
import { TauriLink } from "@sabryio/orpc-tauri/link";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";
import { type Contract, contract } from "./contract";

/**
 * The demo's contract, run through the demo's link, against Tauri's own
 * `mockIPC`. This is the worked example actually working: a route key, the
 * command derived from it, the request context the link injects, and the
 * response validated by the contract's Zod schema.
 */

// The client type comes from the contract, not from `createORPCClient`'s
// type parameter: that parameter is a *client* shape (callable procedure
// nodes), and a contract's `oc.*` leaves aren't callable, so inference
// collapses to `AnyNestedClient`. Same pattern as `src/rpc/index.ts`.
type Client = RouterContractClient<Contract>;

const makeClient = () =>
  createORPCClient(new TauriLink(contract, {})) as Client;

afterEach(() => clearMocks());

describe("demo contract through TauriLink", () => {
  it("invokes the command derived from the route key and returns the parsed output", async () => {
    const invocations: Array<{ command: string; args?: unknown }> = [];
    const id = "b3b6f5e8-1f1a-4c3d-9f2e-1a2b3c4d5e6f";

    mockIPC((command, args) => {
      invocations.push({ command, args });
      if (command === "ping") return { id, message: "pong" };
      throw new Error(`unexpected command: ${command}`);
    });

    const result = await makeClient().ping.ping();

    expect(result).toEqual({ id, message: "pong" });
    expect(invocations.map((call) => call.command)).toEqual(["ping"]);
  });

  it("surfaces a backend rejection as a rejected call", async () => {
    mockIPC((command) => {
      if (command === "ping")
        throw { code: "INTERNAL_SERVER_ERROR", message: "boom" };
      throw new Error(`unexpected command: ${command}`);
    });

    await expect(makeClient().ping.ping()).rejects.toThrow();
  });

  it("does not validate input on the client — the backend is the validator", async () => {
    // Documented behaviour, not an endorsement: the link validates the
    // contract's shape at construction and leaves per-call input to Rust,
    // where `deny_unknown_fields` and the command's own checks live.
    const invocations: string[] = [];
    mockIPC((command) => {
      invocations.push(command);
      return null;
    });

    const client = makeClient();
    await client.planet
      // @ts-expect-error - deliberately wrong input type
      .delete_planet({ input: { id: "not-a-number" } })
      .catch(() => undefined);

    expect(invocations).toEqual(["delete_planet"]);
  });

  it("injects the reserved context key into the invoke args", async () => {
    // `mockIPC` hands the handler `args` as `InvokeArgs | undefined`
    // (a plain record or the positional array) — keep the capture that
    // wide instead of asserting a record shape the mock doesn't promise.
    let captured: unknown;

    mockIPC((command, args) => {
      if (command === "ping") {
        captured = args;
        return { id: "b3b6f5e8-1f1a-4c3d-9f2e-1a2b3c4d5e6f", message: "pong" };
      }
      throw new Error(`unexpected command: ${command}`);
    });

    await makeClient().ping.ping();

    expect(captured).toHaveProperty("context");
  });
});
