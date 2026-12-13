# Changelog

## Unreleased

- Simpler studio layout: the step grid comes first, each row shows a live plot of its equation (replacing the separate math monitor), and one editor under the grid holds the selected sound's equation, knobs, plot, rhythm and effects. The equation lab became **+ New sound**, and bars, beats per bar and squares per beat moved into a Groove menu.
- The studio also runs as a Claude artifact: there it exports MP3 (artifact downloads don't take WAV), share links point at the GitHub Pages site, and the live feed is hidden because its database can't be reached from the artifact sandbox.

## 0.1.0

First release.

- Equation language with a whitelisted parser: variables, functions, oscillators, envelopes, noise, parameters.
- Step patterns for drums and notes/chords, exact-time triggers (`at`) and gate equations.
- Offline rendering (`renderSong`, `toWav`) and live playback with hot-swap (`Player`).
- Track effects: gain, pan, low-pass, high-pass, echo.
- 25 built-in instrument equations and three example songs.
- DJ-studio web app: knobs, step pads, oscilloscope, meters, WAV export, share links.
