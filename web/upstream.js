// The one shared registry. Every copy of Lodelock, a fork or a clone, sends new data here.
// A fork that hosts its own site still sends registry data upstream, so that all copies read one reviewed record.
// See AGENTS.md and CONTRIBUTING.md#one-registry.

export const REPO = "https://github.com/Mark-lichman/lodelock";
export const UPSTREAM_API = "https://jointlc.org/api/lodelock/v1/";

// Where a public submission came from. The Worker stores it in the writer, such as "submission:agent".
// It lets a reviewer see a flood from one kind of client. It grants nothing.
export const VIA = ["web", "agent", "script", "fork"];
