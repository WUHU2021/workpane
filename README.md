# Workpane

[![Checks](https://github.com/ltxom/workpane/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/ltxom/workpane/actions/workflows/checks.yml)&nbsp;[![MIT license](https://img.shields.io/github/license/ltxom/workpane)](LICENSE) [![Node.js 22.13 or later](https://img.shields.io/badge/Node.js-22.13%2B-3C873A?logo=nodedotjs&logoColor=white)](#start-locally)&nbsp;[![MCP over stdio](https://img.shields.io/badge/MCP-stdio-6B4F9F)](#connect-an-agent)

[简体中文](README.zh-CN.md) · [Quick start](#start-locally) · [Connect an agent](#connect-an-agent) · [Showcase](docs/showcase/README.md) · [Documentation](docs/INDEX.md)

**Give your AI agent a workspace.** Workpane is a self-hosted workspace where your agent builds interactive tools. Adjust a floor plan, compare quotes, or mark a task complete. The next time you ask for an update, the agent can pick up from the values you saved.

## [Try the interactive Gallery →](https://ltxom.github.io/workpane/?lang=en-US)

Open a travel plan, explore an interactive Transformer diagram, or try managing tasks in your browser. No installation required.

<a href="docs/showcase/film/workpane-demo-en.mp4"><img src="docs/screenshots/readme-preview-en.gif" width="720" alt="Six interactive pages, then close-ups of a floor plan, a traffic chart and a memory diagram"></a>

[Watch the 25-second workspace demo](docs/showcase/film/workpane-demo-en.mp4) · [Explore all 12 examples](docs/showcase/README.md)

## Start locally

### Linux with Docker Compose

This setup includes the app and its isolated screenshot renderer. From the extracted source directory, run:

```sh
docker compose up --build -d
curl -fsS http://127.0.0.1:18930/api/version
```

Open [Workpane](http://127.0.0.1:18930). On a fresh instance, choose **Try the quote comparison** on Home and change the budget to see the recommendation update. Sample edits reset on reload. The Workpane data volume persists across restarts. If startup fails, check `docker compose logs --tail=80 app preview`.

If Compose requires buildx 0.17 or later, upgrade the plugin or [build the image separately](docs/HOSTING.md#compose-buildx).

### macOS with Node.js

On Apple Silicon with Node.js 24 and npm, double-click `Start-Workpane.command` in Finder or run `./Start-Workpane.command` from the extracted directory in Terminal. It checks Node and the local port, installs the locked dependencies, builds Workpane, then opens the browser after the app answers. Press Control-C in Terminal to stop it. The browser and local MCP tools can use this instance. Screenshots require a separately configured isolated renderer.

Set the interface language under **Settings → Language**. See [Localization](docs/LOCALIZATION.md) and [Hosting](docs/HOSTING.md).

## What your agent can build

<table align="left"><tr><td width="364" valign="top">
  <strong>Interactive floor plan</strong><br>
  <a href="docs/showcase/media/g01-en.mp4"><img src="docs/showcase/media/g01-en.gif" width="336" alt="Drag the workbench deeper to see when the aisle falls below its 90 cm target."></a><br>
  Drag the workbench deeper to see when the aisle falls below its 90 cm target.
</td></tr></table>
<table align="left"><tr><td width="364" valign="top">
  <strong>Traffic analysis</strong><br>
  <a href="docs/showcase/media/g02-en.mp4"><img src="docs/showcase/media/g02-en.gif" width="336" alt="Switch from a week to a month and compare daily sessions with the previous period."></a><br>
  Switch from a week to a month and compare daily sessions with the previous period.
</td></tr></table>
<br clear="all">

<table align="left"><tr><td width="364" valign="top">
  <strong>Generative SVG diagrams</strong><br>
  <a href="docs/showcase/media/g03-en.mp4"><img src="docs/showcase/media/g03-en.gif" width="336" alt="Select a bit on a 32-bit bus and trace it to its byte, chip pin and byte mask."></a><br>
  Select a bit on a 32-bit bus and trace it to its byte, chip pin and byte mask.
</td></tr></table>
<table align="left"><tr><td width="364" valign="top">
  <strong>Quote comparison</strong><br>
  <a href="docs/showcase/media/g04-en.mp4"><img src="docs/showcase/media/g04-en.gif" width="336" alt="Confirm Friday delivery to switch quotes and lift the remaining print budget from ¥20 to ¥60."></a><br>
  Confirm Friday delivery to switch quotes and lift the remaining print budget from ¥20 to ¥60.
</td></tr></table>
<br clear="all">

<table align="left"><tr><td width="364" valign="top">
  <strong>Project progress</strong><br>
  <a href="docs/showcase/media/g05-en.mp4"><img src="docs/showcase/media/g05-en.gif" width="336" alt="Mark the keys as collected and see which exhibition task comes next."></a><br>
  Mark the keys as collected and see which exhibition task comes next.
</td></tr></table>
<table align="left"><tr><td width="364" valign="top">
  <strong>Anchored feedback</strong><br>
  <a href="docs/showcase/media/g06-en.mp4"><img src="docs/showcase/media/g06-en.gif" width="336" alt="Select the entrance-map instruction and leave a note about a child-height map."></a><br>
  Select the entrance-map instruction and leave a note about a child-height map.
</td></tr></table>
<br clear="all">

## Pick up where you left off

An agent updates a supplier’s unit price from ¥18 to ¥15. The order keeps the 48 kits you saved, and the total changes from ¥864 to ¥720.

<a href="docs/showcase/media/p06-en.mp4"><img src="docs/showcase/media/p06-en.gif" width="704" alt="Saved quantity stays at 48 while the agent updates the unit price and total"></a>

Open a venue brief [beside its chart](docs/showcase/media/p01-en.mp4), or [reopen a saved print run on your phone](docs/showcase/media/p03-en.mp4). The workspace also keeps source documents, reminders and inline feedback together.

## Connect an agent

Workpane connects over standard MCP stdio and needs no model-provider account of its own. With an MCP client that supports image responses, your agent can inspect the rendered page at desktop and mobile widths before publishing.

Configure your MCP client to launch the stdio server on the Workpane host. For Compose, replace the example path with the absolute path of the extracted directory.

```json
{
  "mcpServers": {
    "workpane": {
      "command": "docker",
      "args": ["compose", "--project-directory", "/absolute/path/workpane-public", "exec", "-T", "app", "node", "--disable-warning=ExperimentalWarning", "scripts/local-install.mjs", "mcp"]
    }
  }
}
```

If your deployment uses a custom Compose project name or configuration, match it in the MCP command or [target the running app container](docs/HOSTING.md#compose-mcp).

For native Node, see the [native MCP configuration](docs/HOSTING.md#native-node). Once connected, have the agent call `get_guide({})` and `list_workspaces({})` to verify access to the running app.

Copy the [suggested system prompt](docs/AGENT-INSTRUCTIONS.md) into your agent client's custom instructions. If you are an agent setting up Workpane for someone, show them the prompt and offer to help add it to their client.

1. Create a trial workspace and call `workpane_experience_catalog` with `{"workspaceId":"<trial workspace UUID>","input":{"example":"object-comparison"}}`.
2. Call `workpane_capture_preview` with the same `workspaceId` and the returned `previewRequest` as `input`.
3. Verify that the agent can see the rendered 390px screenshot. The client must support MCP image results. From there, use `workpane_design_start` for your own interactive page.

See the [agent API](docs/WORKSPACE-API.md) for permissions and scoped integrations.

## Development

Use Node.js 22.13+ and npm. Run `npm ci`, `npm run build`, `npx playwright install --with-deps chromium`, and `npm test`. See [Contributing](CONTRIBUTING.md) and [Dependency notices](docs/EXPERIENCE-DEPENDENCIES.md).

## License

Workpane's original source, documentation, and bundled original examples and artwork are available under the [MIT License](LICENSE). Third-party components retain their own terms. See the [third-party distribution notes](docs/THIRD-PARTY.md).
