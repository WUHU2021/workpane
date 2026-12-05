# Security

[简体中文](docs/zh-CN/SECURITY.md)

Report suspected security issues through the repository's private vulnerability reporting channel. Include the affected version, the feature and settings involved, and reproduction steps using synthetic data. Omit production credentials and personal data.

Workpane's default browser listener is local to the host. Protect the local operator credential and use the separately authenticated listener with HTTPS termination when serving browsers over a network. See [Hosting](docs/HOSTING.md).

The supported security boundary is a single owner per instance on a trusted host. Use the authenticated HTTPS web entry for network access, and give external integrations only a separately scoped credential. Local operators can access personal state and screenshots. The networkless preview container runs Chromium with container isolation as the outer boundary. The in-process QuickJS limits are an additional control.

Report privately once the maintainer has enabled vulnerability reporting. The maintainer confirms affected versions, coordinates a fix and records the advisory with the patched release. The initial release only supports its current release line. Publication is gated on verifying that the private report channel is enabled on the selected repository.
