# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- `publisher-site`: a malformed percent-encoded path now gets a 400 instead of stopping the server,
  and the path check compares against `public/` with a directory separator.
- `advertiser-landing`: a cookie with malformed percent-encoding is ignored instead of failing the
  request.

### Added

- `publisher-site`: a static publisher site set up for the CrawlClick edge, with a TXT-record check
  and a script that reproduces the console's integration check.
- `advertiser-landing`: keeps `cc_click` and reports the conversion from the server.
- `partner-chat`: a disclosed placement under an answer, confirmed with a signed receipt; also the
  `/crawlclick/*` backend the mobile SDKs call.
- `log-audit`: audits nginx/Apache combined access logs for AI crawler claims against published
  IP ranges.

[Unreleased]: https://github.com/crawlclick/examples/commits/main
