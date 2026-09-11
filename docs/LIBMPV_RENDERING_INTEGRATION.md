# libmpv rendering integration investigation

This document records the Phase 12.2 development-only investigation. Nothing
here is enabled in packaged builds or selected by production playback routing.

## Feature flags

- `ENABLE_LIBMPV_PROTOTYPE=true` enables the Phase 12.1 native libmpv bridge in
  an unpackaged macOS development run.
- `ENABLE_LIBMPV_OVERLAY_PROTOTYPE=true` additionally enables Phase 12.2.
- `LIBMPV_OVERLAY_SURFACE=view|window` selects the two rejected Investigation A
  variants. The normal application starts with all flags absent/false.

## Investigation A

### Same-window `WebContentsView`

The native `NSOpenGLView` rendered real libmpv frames above the primary
`RenderWidgetHostViewCocoa`. A transparent, sandboxed `WebContentsView` was
mounted after it and its React DOM remained live. macOS nevertheless presented
the OpenGL surface above the transparent Chromium view, so controls were not
visible. `NSOpenGLView` does not participate in the sibling CALayer composition
needed by this design.

### Transparent child `BrowserWindow`

Windowed playback visually succeeded. The child control window stayed aligned
when the parent moved (14 px x offset and 72 px y offset remained exact), and
the React controls were interactive above real MKV video. It failed the
fullscreen/lifecycle gate: native macOS fullscreen removed the child renderer
target and destroyed the libmpv session instead of transitioning both surfaces
as one Player. It also necessarily introduces a second focus/window/Spaces
identity. This is not production-viable.

## Investigation B feasibility boundary

The current Electron 34.5.8 runtime can export an offscreen shared texture but
does not expose Electron's external `sharedTexture.importSharedTexture` API.
The runtime probe in `scripts/probe-electron-shared-texture.cjs` confirms this.
That means a libmpv-produced `IOSurfaceRef` cannot be imported into Chromium as
a `VideoFrame` through a supported API in the current application stack.

A zero-copy future prototype would require all of the following:

1. upgrade to a patched Electron release that provides external shared-texture
   import (39.8.5+ at minimum because earlier shared-texture builds have a known
   release-callback use-after-free);
2. a native Metal renderer which asks libmpv's Render API to render into a
   Metal/OpenGL-interoperable IOSurface-backed texture without CPU readback;
3. explicit IOSurface lifetime and GPU synchronization ownership, including a
   new surface or safe reuse policy for in-flight frames;
4. import of that IOSurface in Electron main, transfer to the sandboxed Player
   renderer, and presentation as `VideoFrame` through WebGPU/WebCodecs;
5. color-space, HDR, Retina scaling, frame-pacing and fullscreen validation;
6. an equivalent D3D11 shared-handle implementation on Windows behind the same
   playback adapter.

Proposed data path:

`provider -> libmpv/libavcodec -> VideoToolbox -> libmpv Render API -> Metal/IOSurface -> Electron SharedImage -> VideoFrame -> WebGPU player surface`

The current OpenGL FBO prototype proves libmpv Render API callbacks and hardware
decode, but it does not prove this IOSurface import path. Implementing the next
step on Electron 34 would require unsupported Chromium/ANGLE native internals or
CPU frame copying. Neither is an acceptable production prototype.

## Decision

**C — retain FFmpeg-HLS for production.** Keep the libmpv controller abstraction
and benchmark evidence, but do not adopt either Phase 12.2 compositing path.
Revisit GPU texture sharing only as a separately approved Electron-upgrade and
native Metal proof, using an exact redistributable libmpv/FFmpeg build and no
raw-frame JavaScript/IPC path.
