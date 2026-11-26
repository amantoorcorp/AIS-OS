# Buffer (publish.buffer.com)

Social scheduling tool. Web app lives at publish.buffer.com. Researched 2026-11-26 from web search results. The docs site (developers.buffer.com) was blocked from this cloud session, so nothing below was confirmed against the full API reference.

## Two ways to connect

### 1. Official MCP connector (use this)
- Listed in the Claude connector directory as **"Buffer"**: "Plan, schedule and analyze your social media posts".
- Remote MCP URL: `https://mcp.buffer.com/mcp`
- Tools it exposes include `create_post`, `edit_post`, `delete_post`, `get_post`, `create_idea`, `get_account`, `get_channel`, `get_aggregated_post_metrics`, plus about 14 more.
- **Claude app / cloud sessions:** add it at https://claude.ai/customize/connectors, sign in to Buffer, approve. Then start a new session.
- **Claude Code on desktop:** `claude mcp add --transport http buffer https://mcp.buffer.com/mcp`, then run `/mcp`, pick buffer, and approve.

### 2. GraphQL API (for scripts and automations)
- One endpoint: `POST https://api.buffer.com`
- Auth header: `Authorization: Bearer <personal API key>`. You create the key in Buffer's API settings.
- Scope: the API is meant for personal workflows and automations, using a personal key.
- Only use the documented `api.buffer.com`. Don't use `graph.buffer.com`: it's the web app's own internal endpoint, it's undocumented, and it's unstable.

## Creating posts (GraphQL)
- `createPost` mutation creates text posts.
- Scheduling: mode `customScheduled` + `dueAt` timestamp.
- Drafts: `createPost` with `saveToDraft: true`.
- Images and videos: same mutation, with a video (or image) entry in the `assets` array.
- Media has to be at a **public URL**. Buffer fetches it when the post is created or published.

## TikTok notes
- Trending TikTok sounds **can't** be added on auto-publish, because TikTok's API doesn't expose its music library.
- Posts that go through notification or reminder publishing stay saved in Buffer if you miss the notification. They don't publish on their own.

## To confirm once the docs are reachable
- Rate limits
- Exact `createPost` input fields, and which TikTok-specific options exist
- Which Buffer plan the API and MCP need

## Sources
- https://developers.buffer.com/index.md
- https://developers.buffer.com/reference.md
- https://developers.buffer.com/guides/integrations/claude
- https://buffer.com/integrations/claude
- https://buffer.com/resources/tiktok-reminders/
