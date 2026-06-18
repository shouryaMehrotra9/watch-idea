# HeartBeat DJ: System Tech Stack, Pipeline, & Precision Improvement Dataset

This document provides a highly precise, exhaustive technical dataset mapping out all technologies, Web Audio API nodes, event pipeline mechanisms, and DSP modules currently used in the HeartBeat DJ application, followed by a detailed roadmap of actionable engineering improvements to transform this simulator into a world-class, production-ready product.

---

## 1. System Technologies & "Things Used" Dataset

The application is built entirely as a client-side, high-performance web application, leveraging vanilla browser APIs to achieve low-latency audio processing, dynamic graphics, and event orchestration.

### 1.1 Core Frontend & Graphics Stack
| Technology / Component | Context of Use | Technical Details |
| :--- | :--- | :--- |
| **Vanilla ES6+ JavaScript** | Core application logic | Powering the frontend controller (`app.js`), Event Bus (`pipeline.js`), tracks database (`tracks.js`), and the custom DSP engine (`audio-engine.js`). |
| **HTML5 & CSS3 Grid/Flexbox** | Interface Layout & Smartwatch Simulation | Renders the simulated smartwatch hardware round-screen interface, active workout statistics displays, and the dashboard sidebar with preset selectors. |
| **HTML5 2D Canvas API** | Waveform & Equalizer Visualizer | Direct pixel manipulation using a high-frequency drawing loop driven by `requestAnimationFrame` to render live audio spectrum data at 60 FPS. |
| **CSS3 Custom Keyframe Animations** | Heart Rate Synchronized UI | Pulsating heart icon where its scaling cycle timing is dynamically synchronized to the current BPM using dynamic inline `style.animationDuration` manipulation. |

### 1.2 Event Pipeline Architecture (`pipeline.js`)
The system decouples the **Sensors** (smartwatch simulator), the **UI Controller**, and the **Audio Engine** using a custom Pub/Sub `EventBus` (`Pipeline`) which routes synchronous/asynchronous data packets using standardized event names.

| Standard Event Key (`window.EVENTS`) | Publisher | Primary Subscribers | Payload Type / Schema | Semantic Intent |
| :--- | :--- | :--- | :--- | :--- |
| `BIOMETRIC_UPDATE` | UI Controller (BPM slider/presets) | Audio Engine, UI Controller | `{ bpm: number, source: string }` | Dispatches real-time simulated heart rate changes to trigger speed/zone transitions. |
| `UI_PLAY_PAUSE` | UI Controller (Play watch button) | Audio Engine | `null` | Toggles the global music playback state between active and paused. |
| `UI_NEXT_TRACK` | UI Controller (Next watch button) | Audio Engine | `null` | Commands the engine to select and transition to the next track in the active zone. |
| `UI_PREV_TRACK` | UI Controller (Prev watch button) | Audio Engine | `null` | Commands the engine to skip backwards to the previously played track. |
| `UI_SEEK` | UI Controller (Timeline dragging) | Audio Engine | `{ percent: number }` | Modifies playback playhead position on the active audio deck. |
| `UI_SET_TRACK` | UI Controller (Track list clicking) | Audio Engine | `{ track: object }` | Forces the engine to preload, analyze, and play a selected track object. |
| `UI_START_WORKOUT` | UI Controller (Start Run button) | Audio Engine | `null` | Triggers the workout timer, UI view swap, and initializes the browser's `AudioContext`. |
| `ENGINE_STATE_CHANGE` | Audio Engine (State updates) | UI Controller | `{ isPlaying: boolean, currentTrack: object, currentSection: string, playbackRate: number, isTransitioning: boolean, isSynthFallbackActive: boolean, heartRate: number, audioCurrentTime: number, audioDuration: number, synthStep: number, matchConfidence: number }` | Broadcasts full playback engine telemetry to keep UI visualizer, progress, and indicators in sync. |
| `ENGINE_LOG` | Audio Engine / Pipeline | UI Controller | `{ message: string, type: 'info' \| 'warn' \| 'ai' \| 'transition' \| 'system' }` | Feeds the live companion terminal debugger with real-time computational logs. |
| `ENGINE_TRACK_CHANGE` | Audio Engine (Crossfade completes)| UI Controller | `{ trackId: string }` | Notifies library sidebar to update active track styling highlights. |
| `ENGINE_HAPTIC` | Audio Engine (Transition starts) | UI Controller | `{ duration: number }` | Triggers a simulated smartwatch container chassis physical vibration (vibrate class). |

### 1.3 Audio Processing & DSP Pipeline (`audio-engine.js`)
The `AIDJEngine` represents the core DSP engine. It routes raw audio elements through custom web-audio nodes to achieve seamless transitions and real-time biometric adjustments.

```
       [Deck A (HTML5 Audio)]                        [Deck B (HTML5 Audio)]
                  │                                             │
      ┌───────────▼───────────┐                     ┌───────────▼───────────┐
      │   MediaSourceNode A   │                     │   MediaSourceNode B   │
      └───────────┬───────────┘                     └───────────┬───────────┘
                  │                                             │
      ┌───────────▼───────────┐                     ┌───────────▼───────────┐
      │ BiquadFilterNode (LPF)│                     │ BiquadFilterNode (LPF)│
      └───────────┬───────────┘                     └───────────┬───────────┘
                  │                                             │
      ┌───────────▼───────────┐                     ┌───────────▼───────────┐
      │      GainNode A       │                     │      GainNode B       │
      └───────────┬───────────┘                     └───────────┬───────────┘
                  │                                             │
                  └──────────────────────┬──────────────────────┘
                                         │ (Mixed Stereo Bus)
                             ┌───────────▼───────────┐
                             │   Global AnalyserNode │
                             └───────────┬───────────┘
                                         │
                             ┌───────────▼───────────┐
                             │  AudioContext.dest    │ (Physical Speakers)
                             └───────────────────────┘
```

#### Detailed Node Topology:
1. **Audio Sources**: Dual HTML5 `Audio` elements (`deckA` and `deckB`) enabled with `crossOrigin = "anonymous"`. This lets us load tracks via CORS and stream their frames into the Web Audio Graph without throwing security sandboxing exceptions.
2. **MediaElementAudioSourceNode**: Two nodes created via `audioCtx.createMediaElementSource()` which hook `deckA` and `deckB` as raw inputs.
3. **BiquadFilterNode**: Dynamic frequency controllers (`filterA` and `filterB`) configured as standard `lowpass` filters. Modulating the cutoff frequency (normally open at 20,000 Hz) allows specialized DJ effects such as progressive sweeps during transitions.
4. **GainNode**: Independent amplitude controllers (`gainA` and `gainB`). Ramping gain exponentially (via `exponentialRampToValueAtTime`) or linearly (via `linearRampToValueAtTime`) creates smooth high-fidelity transitions without clipping.
5. **AnalyserNode**: A global spectrum analyser node created with `audioCtx.createAnalyser()`. Setting `fftSize = 256` gives us 128 discrete frequency bins, allowing real-time frequency-domain parsing (`getByteFrequencyData`) which drives the companion visualizer canvas.

### 1.4 Native AI Analysis & Procedural Synthesizers
The engine is equipped with built-in client-side intelligence and audio generator fallback mechanisms:
- **Client-Side Beat & Section Scanner**: Decodes raw audio PCM binaries using `audioCtx.decodeAudioData` into an `AudioBuffer`. A lightweight, custom-written, downsampled peak-detection algorithm calculates the real BPM and segments the track into dynamic athletic zones (`intro`, `verse`, `drop`, `cooldown`) by analyzing sample energy windows.
- **Native Web Audio Oscillators**: If a track fail or audio loading error occurs, the engine initializes oscillator nodes, filters, and envelope schedules to synthetically generate standard workout beats (using sound waves) to prevent the user's workout pace from stalling. It utilizes custom functions like `synthesizeRiser` and `synthesizeBassDropImpact` to generate native synthesized transitions.

---

## 2. Identified Product Bottlenecks & Tech Stack Limits

Through a deep architectural review of the codebase, the following severe bottlenecks and gaps have been mapped out. Correcting these is essential to elevate this prototype into a professional-grade consumer application.

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                              IDENTIFIED CRITICAL BOTTLENECKS & GAPS                                    │
├───────────────────────────────┬──────────────────────────────────────────┬─────────────────────────────┤
│ Issue / Bug / Gap             │ Architectural Cause                      │ Direct User Impact          │
├───────────────────────────────┼──────────────────────────────────────────┼─────────────────────────────┤
│ 1. Pitch-Shift (Chipmunk) Bug │ `preservesPitch` is not set on Decks.    │ Speed changes pitch.        │
│ 2. Main-Thread Blocking Jank  │ File decode & DSP analysis on Main UI.   │ Interface freezes/lags.     │
│ 3. Synth Timer Jitter (Clicks)│ Web fallback synthesizer uses `setInterval`.│ Unstable fallback tempo.    │
│ 4. Single-Channel L/R Bias    │ DSP analyzes left channel only (index 0).│ Inaccurate custom BPM.      │
│ 5. Payload Drift Risks        │ Vanilla pub/sub lacks type definitions.  │ Silent message bugs.        │
│ 6. Sim-Only Smartwatch Data   │ No support for real hardware.            │ Virtual-only utility.       │
└───────────────────────────────┴──────────────────────────────────────────┴─────────────────────────────┘
```

### 2.1 The Pitch-Preservation Oversight (The "Chipmunk" Bug)
* **Architectural Cause**: The companion dashboard visualizer claims `1.00x Pitch-Preserved`, and the system dynamically modulates the deck's `playbackRate` between `0.90` and `1.15` to align with the runner's biometric speed. However, **`deckA.preservesPitch = true` is never set on the HTML5 audio element**.
* **Impact**: Shifting playback speed causes unwanted pitch modifications (e.g., the vocals rise in pitch like a chipmunk when the runner sprints at 150 BPM, or sound deep and sluggish when recovering at 80 BPM).

### 2.2 CPU-Intensive DSP on the Main Thread (UI Jank)
* **Architectural Cause**: When importing custom audio files or running offline track analysis, the system decodes the container (`decodeAudioData`) and immediately runs `analyzeAudioBuffer` (consisting of downsampling, peak detection, and energy envelope calculations on millions of float samples) directly on the main UI thread.
* **Impact**: Parsing a standard 4-minute audio file (containing up to 10+ million samples) blocks the main thread for 2-5 seconds. This results in the webpage freezing, the visualizer halting, physical buttons becoming unresponsive, and the workout timer lagging.

### 2.3 Audio Clock Jitter in Fallback Synthesizer
* **Architectural Cause**: The native Web Audio fallback synth sequences notes using a standard browser `setInterval` loop with a state-step index (`synthStep`).
* **Impact**: `setInterval` runs on the main CPU thread and is heavily susceptible to browser rendering delays, layout thrashing, and trash collection interruptions. This leads to unstable step timing (clock jitter), causing audible clicking, overlapping waveforms, and a sloppy fallback tempo.

### 2.4 Monophonic Beat Analysis Bias
* **Architectural Cause**: The custom analysis method `analyzeAudioBuffer(buffer)` analyzes channel data only at index `0` (`buffer.getChannelData(0)`).
* **Impact**: If a track is masterfully mixed with heavy stereo panning (e.g., bass kick panned hard-right, melody panned hard-left), analyzing only index `0` misses half of the signal energy, leading to highly inaccurate beat-detection or incorrect structural section offsets.

### 2.5 Event Payload Drift (No Interface Enforcement)
* **Architectural Cause**: The `EventBus` has standard constant keys (`window.EVENTS`), but does not enforce a rigid payload schema or typing.
* **Impact**: As the team grows or adds features, developers may pass different data structures to `Pipeline.emit()` without compile-time errors, resulting in runtime failures and silent state synchronization bugs.

---

## 3. Actionable Precision Improvement Dataset (Roadmap)

To resolve all current limitations and build the best possible, world-class athletic music product, the following precision engineering improvements must be applied.

```
┌───────────────────────────────────────────────────────────────────────────────────────┐
│                           IMPROVEMENT IMPLEMENTATION ROADMAP                          │
├─────────────────────────────────────┬───────────────────┬─────────────────────────────┤
│ Architectural Objective             │ Phase             │ Primary Tech/API Leveraged  │
├─────────────────────────────────────┼───────────────────┼─────────────────────────────┤
│ 3.1 Implement True Pitch-Locking    │ Short-Term (P1)   │ HTML5Audio `preservesPitch` │
│ 3.2 Offload DSP to Web Workers      │ Mid-Term (P2)     │ Web Workers API             │
│ 3.3 Accurate Synthesizer Clocking   │ Short-Term (P1)   │ Web Audio Lookahead Engine  │
│ 3.4 Stereo-Summed Audio Analysis    │ Short-Term (P2)   │ Float32 Channel Summing     │
│ 3.5 Type-Safe Event Pipeline        │ Mid-Term (P2)     │ TypeScript Interfaces       │
│ 3.6 Real Web Bluetooth Biometrics   │ Long-Term (P3)    │ Web Bluetooth BLE Profile   │
│ 3.7 Offline Media Storage Cache     │ Mid-Term (P2)     │ Cache API & IndexedDB       │
└─────────────────────────────────────┴───────────────────┴─────────────────────────────┘
```

---

### 3.1 Implement True Pitch-Locking (P1 - High Priority)
Ensure that tempo changes do not modify the track's pitch, keeping vocals and instrumentation natural during dynamic runner speed adjustments.

#### Current Code Context:
```javascript
// audio-engine.js (Line ~218)
let rate = this.heartRate / targetTrack.bpm;
rate = Math.max(0.90, Math.min(1.15, rate));
inactiveDeck.playbackRate = rate;
```

#### Actionable Resolution:
Update `audio-engine.js` so that both audio deck elements are explicitly instantiated with `preservesPitch` toggled on across all modern browser engines.
```javascript
// Add to AIDJEngine Constructor:
const setupDeckPitchLock = (deck) => {
  deck.preservesPitch = true;
  deck.mozPreservesPitch = true;
  deck.webkitPreservesPitch = true;
};
setupDeckPitchLock(this.deckA);
setupDeckPitchLock(this.deckB);
```

---

### 3.2 Offload DSP & Beat Detection to Web Workers (P2 - Medium Priority)
Decouple the heavy math of downsampling and peak-finding from the UI thread, ensuring continuous 60fps rendering during track imports.

```
 [Main Thread (app.js)]                          [Web Worker (dsp-worker.js)]
         │                                                    │
         │  1. Read local file                                │
         │  2. decodeAudioData to AudioBuffer                 │
         │  3. Extract Float32Array channel data              │
         │                                                    │
         │─── postMessage({ channelData }, [channelData]) ───>│ (Zero-Copy Transfer)
         │                                                    │
         │                                                    │─── run detectBPM()
         │                                                    │─── run detectSections()
         │                                                    │
         │<── postMessage({ bpm, sections }) ─────────────────│
         │                                                    │
         │  4. Append custom track metadata                   │
         │  5. Re-render UI library                           │
```

#### Actionable Resolution:
Create a worker file `dsp-worker.js` and move the core mathematical routines (`detectBPM`, `detectSections`) into it. Use **Transferable Objects** (`ArrayBuffer`) to pass the raw channel array with zero-copy overhead.

#### `dsp-worker.js` Design:
```javascript
self.onmessage = function(e) {
  const { channelData, sampleRate } = e.data;
  
  // Custom DSP calculations
  const bpm = detectBPM(channelData, sampleRate);
  const sections = detectSections(channelData, sampleRate);
  
  self.postMessage({ bpm, sections });
};

function detectBPM(channelData, sampleRate) { /* High CPU math here */ }
function detectSections(channelData, sampleRate) { /* High CPU math here */ }
```

#### Main-thread Web Worker Dispatcher:
```javascript
// Inside App Uploader
const channelData = audioBuffer.getChannelData(0); // Float32Array
const worker = new Worker('dsp-worker.js');

// Transfer buffer directly to worker memory - zero main-thread impact!
worker.postMessage({ 
  channelData: channelData.buffer, 
  sampleRate: audioBuffer.sampleRate 
}, [channelData.buffer]);

worker.onmessage = function(e) {
  const { bpm, sections } = e.data;
  // Apply analysis results and refresh UI...
};
```

---

### 3.3 Audio-Context Clocked Synthesizer Loop (P1 - High Priority)
Migrate the fallback synth sequencer from browser-timed `setInterval` to the Web Audio Context scheduler timeline to eliminate audio clicking and timing jitters.

#### Current Code Context:
```javascript
// audio-engine.js (Line ~962)
this.synthIntervalId = setInterval(() => {
  this.playSynthStep();
}, bpmIntervalMs);
```

#### Actionable Resolution:
Implement Chris Wilson's *"A Tale of Two Clocks"* lookahead scheduling pattern. Use a short setInterval (e.g. 25ms) as a lookahead trigger, but schedule actual synthesizer audio parameters precisely using Web Audio Context time (`audioCtx.currentTime`).

```javascript
class AIDJEngine {
  constructor() {
    this.lookaheadMs = 25.0; // How frequently to call scheduling function
    this.scheduleAheadTimeSec = 0.1; // How far ahead to schedule audio
    this.nextNoteTimeSec = 0.0; // When the next note is due
    this.synthBpm = 120;
  }

  startSynthLoop() {
    this.nextNoteTimeSec = this.audioCtx.currentTime;
    this.synthIntervalId = setInterval(() => this.scheduler(), this.lookaheadMs);
  }

  scheduler() {
    // While there are notes to play before the next interval, schedule them
    while (this.nextNoteTimeSec < this.audioCtx.currentTime + this.scheduleAheadTimeSec) {
      this.scheduleNote(this.synthStep, this.nextNoteTimeSec);
      this.advanceNote();
    }
  }

  advanceNote() {
    const secondsPerBeat = 60.0 / this.synthBpm;
    this.nextNoteTimeSec += 0.25 * secondsPerBeat; // 16th note steps
    this.synthStep = (this.synthStep + 1) % 16;
  }

  scheduleNote(step, time) {
    // Schedule oscillator start/stop and gain envelopes at EXACT time
    const osc = this.audioCtx.createOscillator();
    const gainNode = this.audioCtx.createGain();
    
    osc.connect(gainNode).connect(this.audioCtx.destination);
    
    // Exact sample-accurate scheduling
    gainNode.gain.setValueAtTime(0.2, time);
    gainNode.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    
    osc.start(time);
    osc.stop(time + 0.15);
  }
}
```

---

### 3.4 Stereo-Summed Channel Analysis (P2 - Medium Priority)
Incorporate a complete stereo mixdown step during audio parsing to support tracks that utilize wide stereo separation.

#### Current Code Context:
```javascript
// audio-engine.js (Line ~1650)
const channelData = buffer.getChannelData(0);
```

#### Actionable Resolution:
In `analyzeAudioBuffer`, sum left and right channels into a single monophonic helper array to ensure beat-detection reads all frequency elements equally.
```javascript
analyzeAudioBuffer(buffer) {
  const sampleRate = buffer.sampleRate;
  const numChannels = buffer.numberOfChannels;
  let channelData;

  if (numChannels > 1) {
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    channelData = new Float32Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      channelData[i] = (left[i] + right[i]) * 0.5; // Average stereo channels
    }
  } else {
    channelData = buffer.getChannelData(0);
  }

  const bpm = this.detectBPM(channelData, sampleRate);
  const sections = this.detectSections(channelData, sampleRate);

  return { bpm, sections };
}
```

---

### 3.5 Type-Safe Pub/Sub Event Pipeline (P2 - Medium Priority)
Upgrade the central decoupled communication pipeline to TypeScript to guarantee strict compile-time verification of payload interfaces.

```typescript
// Define explicit interfaces for Event Payloads
interface BiometricPayload {
  bpm: number;
  source: string;
}

interface SeekPayload {
  percent: number;
}

interface TrackPayload {
  track: {
    id: string;
    title: string;
    artist: string;
    bpm: number;
    zone: string;
    url: string;
    sections: Record<string, { start: number; end: number; label: string; energy: number }>;
  }
}

// Strictly Typed Event Registry Map
interface EventRegistry {
  'biometric_update': BiometricPayload;
  'ui_play_pause': void;
  'ui_seek': SeekPayload;
  'ui_set_track': TrackPayload;
  // ... rest of events
}

class TypedEventBus {
  private events: { [K in keyof EventRegistry]?: Array<(data: EventRegistry[K]) => void> } = {};

  on<K extends keyof EventRegistry>(event: K, callback: (data: EventRegistry[K]) => void): void {
    if (!this.events[event]) this.events[event] = [];
    this.events[event]!.push(callback);
  }

  emit<K extends keyof EventRegistry>(event: K, data: EventRegistry[K]): void {
    const callbacks = this.events[event];
    if (callbacks) {
      callbacks.forEach(callback => callback(data));
    }
  }
}
```

---

### 3.6 Real Hardware Integration: Web Bluetooth API (P3 - Future Priority)
Transition the system from a simulator-only dashboard to a genuine exercise companion by streaming real heart rate biometrics directly from physical sports hardware.

#### Architectural Lever: Web Bluetooth API
Most physical sports chest straps and smartwatches (e.g., Polar H10, Garmin, Apple Watch Bluetooth Broadcaster) broadcast heart rate data using standard **GATT (Generic Attribute Profile) Services**.

- **GATT Service UUID**: `0x180D` (Heart Rate Service)
- **GATT Characteristic UUID**: `0x2A37` (Heart Rate Measurement)

```javascript
// Web Bluetooth Connection Handler in app.js
async function connectPhysicalHeartRateMonitor() {
  try {
    logToConsole("Requesting physical BLE Heart Rate devices...", "system");
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: ['heart_rate'] }]
    });

    logToConsole(`Connecting to device: ${device.name}...`, "system");
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService('heart_rate');
    const characteristic = await service.getCharacteristic('heart_rate_measurement');

    logToConsole("Enabling biometric notification listener...", "system");
    await characteristic.startNotifications();
    characteristic.addEventListener('characteristicvaluechanged', handleBiometricValue);
  } catch (error) {
    logToConsole(`Bluetooth connection failed: ${error.message}`, "warn");
  }
}

function handleBiometricValue(event) {
  const value = event.target.value;
  // Parse heart rate value (first bit indicates flags, second byte is heart rate)
  const flags = value.getUint8(0);
  const rate16 = flags & 0x01;
  let physicalBpm;
  if (rate16) {
    physicalBpm = value.getUint16(1, true);
  } else {
    physicalBpm = value.getUint8(1);
  }

  // Publish physical biometric data directly into our existing Event Pipeline!
  Pipeline.emit(EVENTS.BIOMETRIC_UPDATE, { bpm: physicalBpm, source: 'hardware_ble' });
}
```

---

### 3.7 Offline Track Persistence & Caching (P2 - Medium Priority)
Prevent workout track interruptions due to cellular dead zones during outdoor runs by caching decoded audio buffers and track source files locally in client memory.

#### Architectural Lever: Cache API and IndexedDB
* **Source Audio Files**: Store `.mp3`/`.m4a` binaries inside the browser's native **Cache API** (similar to Service Worker asset caching).
* **AI Analysis Structures**: Store computed BPM, analyzed sections, and high-intensity threshold metrics inside **IndexedDB** keyed by track ID.

```javascript
// Caching Audio Elements locally
async function cacheTrackLocally(trackId, trackUrl) {
  const cache = await caches.open('heartbeat-dj-track-assets');
  logToConsole(`Caching asset locally for off-grid usage: ${trackId}`, "system");
  await cache.add(trackUrl);
}

// Retrieving cached resource URL
async function getPlaybackUrl(track) {
  const cache = await caches.open('heartbeat-dj-track-assets');
  const response = await cache.match(track.url);
  if (response) {
    logToConsole(`Loaded '${track.title}' locally from browser Cache storage.`, "system");
    return track.url; // Or object URL if served fully offline via Service Worker
  }
  return track.url; // Live fallback
}
```

---

## 4. Summary: Transforming Prototype to Market-Ready

By enacting this targeted technical improvement roadmap, the **HeartBeat DJ** application transitions from a neat smartwatch simulator layout into a robust, elite, hardware-compatible music automation platform.

1. **Immediate P1 Tasks**: Apply **True Pitch-Locking** (`preservesPitch = true`) on both audio decks and migrate the fallback synth sequencer to a **sample-accurate Web Audio Timeline lookahead**. This immediately delivers flawless, professional audio fidelity without tempo glitches.
2. **Structural P2 Tasks**: Sum stereo channels for accurate beat detection, move heavy CPU calculations into a background **Web Worker** thread, and leverage **IndexedDB / Web Cache API** for complete offline functionality.
3. **Hardware P3 Tasks**: Leverage the **Web Bluetooth API** to connect real-world sports chest straps or wrist wearables, turning this visual simulator into a legitimate, market-ready, real-time responsive run-companion app.
