# Changelog

## A new link preview

- `docs/og.png`, the picture shown when the site is shared, is the current app: the record playing, "Beats from math.", "An equalizer where every sound is an equation." and a kick drum's equation with its plot. Its source is `docs/og-src/og.html` (open it in a browser at 1200×630 and screenshot to remake it). Large-image cards on X and others.

## A shorter guide

- Every guide step is a short instruction and one line: Press play · Tap 3 squares · Change a note · Drag a slider · Write your own · Press Done · Listen. The step counter and "Your turn" lines are gone; the dots show where you are, and a step that wants 3 taps counts them (1 / 3).

## One thing at a time in the studio, and a way to start

- The studio has no tabs any more: it shows the sound you tapped, with its steps 1 2 3. + Add sound under the beat opens the equation writer there ("Equation studio · New sound"), with ← Back to the sound you had open, and a link to the ready-made instruments.
- A first visit asks how to start: Remix a song (Fibonacci Funk, with the guide) or Start from scratch (an empty My beat, straight into writing your first sound). The choice is remembered, and the song menu still switches any time.

## Keyboard piano, and a sound card in three steps

- Your computer keyboard plays the piano, like a music app: A S D F G H J K are the white keys (A is C), W E T Y U O P the black ones, Z and X move down or up an octave, Shift adds to a chord. Each piano key shows its letter. After you tap a lit square in a row, the next key you play sets that note.
- The sound card is three steps with a step bar at the top: 1 Sound (sliders and math, effects under it), 2 Notes (the piano), 3 Rhythm. Only the current step is on screen, each fits without scrolling, and Back / Next move between them. Tapping a note in the beat, or playing the keyboard, goes to Notes.
- The card's name, Hear it, Solo and Remove sit on one row. On laptop screens the top bar stays one row (Export is an icon), long equations show their first lines until you press Open ⤢, and on short screens the small plot folds under the math.

## Two panels: equation studio and beat

- The page is two panels. On the left, the equation studio: type any equation, see its plot, press Hear it to hear it on its own (the plot sweeps along as it plays), then Add to beat. Tapping a sound's name opens that sound in the studio instead, with its sliders and math. Two tabs switch between the two.
- On the right, the beat. Every row ends in a small plot of its equation that lights up along the curve each time it plays.
- The studio starts with a plucked sine ready to hear. On phones the beat comes first and the studio sits under it.
- The guide's math step opens New sound in the studio.

## Midnight colour, no scrolling

- The background is an ambient sky gradient: deep blue at the top, soft sky blue below, with light glows. The editor panel is see-through so the sky shows behind the grid, and the record view and intro share it.
- The mixer is gone from the page, so the editor fits without scrolling. Each grid row keeps its mute button.
- The live feed is now a drawer: a Feed button in the top bar slides it in from the right, and picking a beat closes it.

## Unreleased

- Opens on Fibonacci Funk (first in the menu), and comes back to whatever song you had open. My beat in the menu is a blank kit to make your own.
- Done · Listen presses the beat onto a record: the grid spins and rounds into a disc, which drops onto a turntable, and the tone arm swings on while it plays.
- Removed the live-effect pads, the All controls button and the Examples button (the songs are in the menu). Controls still appear as you use them.
- The editor is a grid: one row per sound with its name on the left, the bar's steps as squares left to right, numbered by beat, and a playhead sliding across. The circle lives on as the record in listen mode.
- The sound card leads with plain sliders (Brightness, Length, Hammer, and so on), with the live equation and its plot in a compact panel at the top right. Sliders and the equation's numbers move together; "Open" expands the math to edit or type it.
- The guide hides while the record is up, and talks in rows and squares.
- Start by making: the page opens on My beat, a one-bar kit (Kick, Snare, Hat, Bass, Chords, Melody) with no hits yet. The first hit you tap starts the loop, Chords rings add a chord, and My beat is saved between visits. The six songs moved to Examples (a button in the top bar, and a group in the song menu); from an example, "Back to my beat" returns to yours, and "New beat (start over)" clears it. The guide now walks you from an empty kit to a finished beat.
- Buttons have squarer corners.
- The piano equation is shorter (five partials) so it reads on one card.
- Six new songs, all piano-led: Golden Ratio (lo-fi, the new default), Pi Day (piano house, chords and a melody instead of stabs), Euler's Rain (soft piano), Prime Time (dark piano trap, rim shots on prime steps), Fibonacci Funk (a tom on Fibonacci steps) and Pythagoras (pop, I-V-vi-IV). The first seven songs live on as `CLASSIC_SONGS` for `examples/render.mjs`.
- Smoother record: songs render in a background worker, switching records swaps the disc and plays the new song from the top, and the record stops redrawing the hidden editor underneath it.
- Melodies are on the piano: Smooth Function's electric piano, Floor Function's pluck, Fourier Drive's square lead and Trig Homework's lo-fi keys are now the hammered-string piano. Square One keeps its chiptune.
- The FM bell is gone. The melodies that used it (Hyperbolic 808, Sine of the Times, Trig Homework) are now on the piano, an octave lower, and older songs or links with a bell play it on the piano too.
- Pointing at a ring lights it up, dims the others and says what a tap does ("Snare · tap to add a hit"). The guide's card no longer covers the circle, and the simple view hides the "Follow the beat" switch.

- Listen mode: the circle is the editor and the CD is the finished record. The page opens on the record, which turns once per loop under a laser. Every coloured mark is a real hit at its real time, and it lights and throws sparks as the laser crosses it. The disc breathes with the kick and the rings glow with their sound's level. "Remix this song" flies the disc into the circle to edit; "◉ Done · Listen" presses your edit back onto the record. ‹ › and ← → flip records, the pads work here too, and Esc goes to the editor.

- Simple first: a first visit shows only the circle, play and the pads. The sound card appears when you tap a ring, the mixer once you shape a sound or add a few hits, and the equation box behind "Write your own sound". "All controls" shows everything; what you've unlocked stays on later visits.
- The CD's coloured grooves are switches: tap one (or its chip below the disc) to switch that sound on or off before you play. The centre label is the play button.

- The page opens on a CD: its grooves are the beat's own rings, ‹ › flips between records, and tapping it spins the disc up and flies it into the circle, where the same rings carry on as the player. This replaces the "Tap to drop the beat" splash.

- "Make your first beat": the ? tour is now a hands-on guide that waits for you to press play, tap steps, drag a number and hold a pad, ticking each one off. The page stays usable while it runs.
- Inside a Claude artifact, the live feed now works on the artifact's own shared database (`feed-artifact.js`): everyone who can open the page sees the beats, each person posts (newest 8 kept) and likes from their own record, and the owner can remove any beat.

- The deck: a mixer along the bottom with a fader, level meter, mute and solo for every sound, and four performance pads you hold for live effects (filter, echo, stutter, build-and-drop; keys 1-4). The circle pulses with the drums. Pad effects shape what you hear live, not the export.

- Two-panel layout: the beat and the selected sound each get a full-height panel; the sound panel scrolls on its own, and the two panels hold down to 700px wide.
- Inter replaces Space Grotesk and most of the monospace; monospace stays only where you type code.

- Your own sound: an equation bar under the circle takes any math you type, previews it in the circle as you type, plays it, and adds it to the beat with its unknown names as draggable numbers. The "How the math works" section is gone; its reference lives in the equation editor under "What can I use?".
- Piano: a new preset (hammered strings), and a piano keyboard for every sound with notes, to play it at any pitch or set a step's note (shift adds to the chord).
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
