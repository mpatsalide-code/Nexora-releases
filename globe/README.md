# Earth, live sun
Open via a web server (python3 -m http.server 8765, then http://localhost:8765). Add ?at=2026-06-21T12:00:00Z to freeze time.
- Sun = real subsolar point from the UTC clock (declination + equation of time). Console self-test prints ALL PASS (7/7).
- "Show my location" only on button press; falls back to the time-zone longitude. Nothing leaves the page.
- Three.js r128 (MIT, vendor/). Textures are from ../assets/gemini/globe; their origin/licence is unconfirmed.
- Not tested: Safari/Firefox/real phone, DST edge days. Day approximations leave the sun up to ~0.5 deg off.
