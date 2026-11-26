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

## Channels in scope: Instagram, Facebook, YouTube
TikTok and the other networks are out of scope.

Per-network settings go in an optional `metadata` object on the post. Its type in the schema is `PostInputMetaData`. Exact field names aren't confirmed yet.

### Instagram
- Post types: feed post or Reel. A Reel needs exactly one video with a valid public URL.
- Video: MP4 or MOV only, 100MB max (from Buffer's support article; may be out of date).
- Known bug (Buffer roadmap): `firstComment` set through the API gets silently dropped. Add first comments by hand until Buffer fixes it.
- Reported issue: Buffer downloads the video in the background after the post is created, so a Reel can fail without any error. Check it actually went out.

### Facebook
- Any video with a 9:16 aspect ratio gets published as a Reel.
- Facebook ignores the thumbnail you pick in Buffer.

### YouTube
- Supports Shorts. One post can set the title, privacy setting and category.
- Custom thumbnails aren't supported through Buffer. Set them in YouTube Studio.
- Shorts file limit is 10GB.

## To confirm once the docs are reachable
- Rate limits
- Exact `PostInputMetaData` field names for Instagram, Facebook and YouTube
- Which Buffer plan the API and MCP need

## Sources
- https://developers.buffer.com/index.md
- https://developers.buffer.com/reference.md
- https://developers.buffer.com/guides/integrations/claude
- https://buffer.com/integrations/claude
- https://support.buffer.com/article/616-uploading-and-sharing-links-to-videos
- https://developers.buffer.com/roadmap
- https://buffer.com/resources/coding-kitty-case-study/
