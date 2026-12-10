# Glitch Studio

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React, strict TypeScript, Canvas 2D and a module Web Worker. Uses the existing dependencies in `base`; no runtime image service.

## Product Purpose

An independent portfolio photo editor. Upload a local image, combine RGB separation, VHS, pixelation and matrix code, compare with the original, then download the processed image as PNG or JPEG.

## Users

Portfolio visitors using a desktop browser or mobile Telegram WebView. This usage context is inferred from the explicit mini-app brief; no separate interview was run by this scoped subagent.

## Capabilities and Constraints

Photos stay in browser memory. Support JPEG, PNG and WebP up to 24 MB. Preserve aspect ratio and EXIF orientation. Keep working images within 2048 px on the longest side and four million pixels, explain any reduction, and reject images above 80 megapixels before decoding where headers provide dimensions. A bundled licensed demonstration photo opens immediately. No account, backend, shop, generated image or remote publishing.

## Brand Commitments

Own title `Glitch Studio`; neutral light gray, black and white controls, large photo preview, readable labels and numerical sliders. Touch and keyboard operation, visible focus and useful errors. No store naming substitution.
