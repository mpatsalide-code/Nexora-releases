# Nexora Proxy Skeleton

The proxy provides a local CORS-friendly route for testing HLS streams:

```text
http://127.0.0.1:4873/proxy?url=https%3A%2F%2Fexample.com%2Flive.m3u8
```

Before production, add allowlists, signed playlist URLs, rate limits, and request logging appropriate to your IPTV provider agreements.
