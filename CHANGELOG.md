# Changelog

## Unreleased

- New studio design, Orbit: the loop is a circle with one ring per sound and the play button at its centre over a circular scope; sounds are named beside their rings. The selected sound's card shows its equation typeset as math, and every number in it, named or not, can be dragged to change the sound. A picker shows every preset with its wave. Bars, beats per bar and steps per beat sit in a Groove menu; the circle shows one bar at a time and follows the beat.
- The studio also runs as a Claude artifact: there it exports MP3 (artifact downloads don't take WAV), share links point at the GitHub Pages site, and the live feed is hidden because its database can't be reached from the artifact sandbox.

## 0.1.0

First release.

- Equation language with a whitelisted parser: variables, functions, oscillators, envelopes, noise, parameters.
- Step patterns for drums and notes/chords, exact-time triggers (`at`) and gate equations.
- Offline rendering (`renderSong`, `toWav`) and live playback with hot-swap (`Player`).
- Track effects: gain, pan, low-pass, high-pass, echo.
- 25 built-in instrument equations and three example songs.
- DJ-studio web app: knobs, step pads, oscilloscope, meters, WAV export, share links.
