# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- `publisher-site`: `npm start` and the scripts start on Windows and from paths with spaces (#9).

- `log-audit`: nginx lines with a `"-"` request are parsed, not counted as malformed (#11).
- `publisher-site`: check-txt.mjs accepts a URL or any-case host and checks the right record name (#12).

### Added

- `log-audit`: `--registry FILE` audits against a local copy of crawlers.json (#10).

- `publisher-site`: a static publisher site set up for the CrawlClick edge, with a TXT-record check
  and a script that reproduces the console's integration check.
- `advertiser-landing`: keeps `cc_click` and reports the conversion from the server.
- `partner-chat`: a disclosed placement under an answer, confirmed with a signed receipt; also the
  `/crawlclick/*` backend the mobile SDKs call.
- `log-audit`: audits nginx/Apache combined access logs for AI crawler claims against published
  IP ranges.

[Unreleased]: https://github.com/crawlclick/examples/commits/main
