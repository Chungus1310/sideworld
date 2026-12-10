# Implementation decisions

| Decision | Reason and consequence |
|---|---|
| Local Node 24 SQLite adapter with the same Worker API and SQL | Runs with no provider accounts and tests actual SQL transactions. Cloudflare D1 and Queue bindings still require Wrangler or a deployed test. |
| Direct OAuth authorization-code implementation | The offline dependency mirror did not contain Arctic. The implementation uses fixed endpoints, hashed single-use state, browser binding, GitHub PKCE, and opaque sessions. No live callback has been exercised. |
| React Router, typed fetch hooks and CSS tokens | Keeps the dependency set small and supports same-origin, no-store private reads. Client state is invalidated on identity changes. |
| Chronological feed and following filter | Provides stable bounded keysets. Discovery and content-specific ordering are separate UI surfaces. |
| Curated PNG avatars and opt-in card downloads | The free deployment has no trusted upload decoder or approved external image classifier. New arbitrary media stays disabled. |
| Structured terminal outputs with bounded prefetch | The default uses JSON with typed, scoped graph and thread context. Verified tool-capable models can use the terminal submit_sideworld_actions function through AI_TOOL_MODELS. The server validates the call and its output before an action can be committed. |
| Member-based DM requests before the first message | The recipient explicitly accepts the connection before a transcript can be created. |

