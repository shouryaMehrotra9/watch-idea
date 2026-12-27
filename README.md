# HeartBeat DJ — AI Smartwatch Run DJ Simulator

**HeartBeat DJ** is a real-time, heart-rate-responsive smartwatch music engine and simulator. It continuously reads a runner's heart rate (BPM), scales track tempo and energy in real time, predicts upcoming intensity shifts, and performs beat- and phrase-aligned DJ transitions between tracks.

---

## Key Features

- **Interactive Smartwatch Simulator (`index.html`):** Live workout view with BPM, pulse-synced heart icon, elapsed time, distance, pace, calories, track marquee, playback controls, and interactive hardware buttons (**Action Button** to spike HR to `165 BPM` for a drop; **Digital Crown** to cycle tracks).
- **Dual-Deck Web Audio Graph (`audio-engine.js`):** Two independent `<audio>` decks (`Deck A` / `Deck B`) routed through optional `Jungle` granular delay-line pitch shifters, `BiquadFilterNode`s, `GainNode`s, and a shared `AnalyserNode` for real-time FFT visualization.
- **Two Tempo-Stretching Modes:**
  - **Native High-Fi:** Uses browser `preservesPitch = true` for clean time-stretching (`0.80x–1.55x`).
  - **Granular DSP:** Routes audio through Chris Wilson's `Jungle` pitch shifter.
- **HR Zone Hysteresis & Predictive Preloading:**
  - `warmup` (`< 110 BPM`), `cardio` (`110–144 BPM`), and `peak` (`>= 145 BPM`) with `±5 BPM` hysteresis buffers and a 3-second dwell guard.
  - 20-second linear regression predicts upcoming zone changes and speculatively preloads the top candidate on the inactive deck.
- **7 Built-In DJ Transition Styles:** `filter_sweep`, `tempo_slam`, `echo_out`, `bass_cut`, `tape_stop`, `pitch_riser`, and `dramatic_swell`, with equal-power crossfades and a 30-second post-transition cardiac feedback loop that updates the user's `tasteProfile`.
- **Client-Side ML Audio Analysis & Caching:** Extracts BPM, structural sections (`intro`, `verse`, `drop`, `cooldown`), musical key, and 7-dimensional FFT chunk embeddings (`embedChunks`), persisted in IndexedDB (`DJDatabase`).
- **Optional Gemini AI Brain (`server.js`):** Latency-hedged (`600ms` timeout) track and chunk selection via `/api/dj-brain` (`gemini-2.0-flash`), falling back seamlessly to local cosine similarity and section rotation when offline.
- **Procedural Synth Fallback:** Generates a Web Audio kick/hi-hat/snare/melody loop synced to live heart rate if audio files are unavailable.
- **Architecture Explorer (`flow.html`) & Full Pipeline Guide (`PRODUCT_AND_PIPELINE.md`):** Interactive visual architecture diagram and detailed technical walkthrough.

---

## Project Structure

| File | Description |
| :--- | :--- |
| `server.js` | Node.js static + byte-range audio server (`127.0.0.1:9000`) and Gemini API proxy (`/api/dj-brain`, `/api/setup-key`, `/api/key-status`, `/api/disconnect-key`, `/api/log`). |
| `index.html` / `index.css` | Smartwatch chassis, workout views, companion dashboard, and equalizer UI. |
| `pipeline.js` | Pub/Sub `EventBus` (`window.Pipeline`) and standardized `EVENTS` constants. |
| `app.js` | UI bindings, workout metrics simulation, `<canvas>` equalizer, timeline scrubbing, and Gemini key panel. |
| `tracks.js` | Pre-configured `TRACKS` catalog with BPM, energy, zone tags, and section timestamps. |
| `audio-engine.js` | `AIDJEngine`, `Jungle` pitch shifter, `DJDatabase` (IndexedDB), FFT/ML analyzer, and synth fallback. |
| `flow.html` | Interactive system architecture & flow explorer. |
| `PRODUCT_AND_PIPELINE.md` | Detailed product overview and step-by-step pipeline documentation. |

---

## Running Locally

1. **Start the Node.js server:**
   ```bash
   node server.js
   ```
2. **Open the Simulator:**
   Visit `http://127.0.0.1:9000/` in your browser.
3. **Open the Architecture Explorer:**
   Visit `http://127.0.0.1:9000/flow.html`.
4. **Optional — Connect Gemini AI Brain:**
   Paste a Gemini API key into the **Gemini AI Brain** panel in the dashboard and click **Connect** (or set `GEMINI_API_KEY` in your environment before starting `server.js`). Without a key, the engine runs in **Offline Mode** using local cosine similarity and harmonic key matching.
