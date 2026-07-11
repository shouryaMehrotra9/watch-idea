class AIDJEngine {
  constructor(onLogCallback, onStateChangeCallback) {
    this.onLog = onLogCallback || ((msg, type = "info") => {
      console.log(`[${type.toUpperCase()}] ${msg}`);
      if (typeof Pipeline !== 'undefined' && typeof EVENTS !== 'undefined') {
        Pipeline.emit(EVENTS.ENGINE_LOG, { message: msg, type: type });
      }
    });
    this.onStateChange = onStateChangeCallback || (() => {
      if (typeof Pipeline !== 'undefined' && typeof EVENTS !== 'undefined') {
        Pipeline.emit(EVENTS.ENGINE_STATE_CHANGE, {
          isPlaying: this.isPlaying,
          currentTrack: this.currentTrack,
          playbackRate: this.playbackRate,
          currentSection: this.currentSection,
          isTransitioning: this.isTransitioning,
          isSynthFallbackActive: this.isSynthFallbackActive
        });
      }
    });
    
    this.audioCtx = null;
    
    // Dual Deck Architecture
    this.deckA = new Audio();
    this.deckB = new Audio();
    this.deckA.crossOrigin = "anonymous";
    this.deckB.crossOrigin = "anonymous";
    this.activeDeck = 'A'; // 'A' or 'B'
    
    // Web Audio Nodes
    this.sourceA = null;
    this.sourceB = null;
    this.pitchShifterA = null;
    this.pitchShifterB = null;
    this.filterA = null;
    this.filterB = null;
    this.gainA = null;
    this.gainB = null;
    this.analyserNode = null;
    this.dspActiveA = null;
    this.dspActiveB = null;
    
    // IndexedDB Caching Database
    this.db = new DJDatabase();
    
    // Biometric & Prediction State
    this.hrHistory = [];
    this.zoneChangeStartTime = null;
    this.potentialZone = null;
    this.predictedCandidates = [];
    this.lastPredictedZone = null;
    
    // Engine State
    this.isPlaying = false;
    this.currentTrack = null;
    this.previousTrackId = null;
    this.currentZone = 'cardio';
    this.heartRate = 120;
    this.playbackRate = 1.0;
    this.stretchEngineMode = 'native';
    this.isTransitioning = false;
    this.currentSection = 'intro';
    
    // Playback Slicing and Repeat Rotation State
    this.trackPlayStartTime = 0;
    this.targetSliceDuration = 120; // 120s minimum playback time before transitioning
    this.maxTrackPlayDuration = 150; // 150s maximum playback time for any song before forcing a transition
    this.trackSessionCount = {};  // Track how many times each song is played to rotate sections
    this.lastTransitionStyle = ''; // Track last transition style to enforce variety
    this.activeTransitionInterval = null; // Store active tempo slam interval
    this.lastTransitionTime = 0; // Timestamp of last transition completion (in seconds)
    this.minPlayTimeBetweenTransitions = 30; // 30 seconds minimum playback cooldown between auto-switches
    this.masterGain = null;
    this.preloadedTrack = null;
    this.recentEnergyHistory = [];
    this.transitionHistoryLog = [];
    this.workoutStats = { elapsedSeconds: 0, distanceKm: 0.0 };
    this.tasteProfile = { styles: {}, genres: {} };
    
    // Fallback Procedural Beat Synthesizer
    this.isSynthFallbackActive = false;
    this.synthIntervalId = null;
    this.synthStep = 0;
    
    // Recently played history to prevent repetitive loops
    this.playedHistory = [];
    this.playedChunksHistory = [];
    
    // Gemini AI Brain proxy flag
    this.geminiApiKey = null;
    fetch('/api/key-status')
      .then(res => res.json())
      .then(data => {
        if (data.hasKey) this.geminiApiKey = 'PROXY_CONNECTED';
      })
      .catch(() => {});
    
    // Chunk embedding in-memory cache (mirrors IndexedDB, avoids re-parse on hot path)
    this.chunkEmbeddingCache = {};
    
    // Centralized Event listeners for both decks
    const setupDeckListeners = (deck, deckName) => {
      deck.addEventListener('timeupdate', () => {
        if (this.activeDeck === deckName) this.checkSectionCues();
      });
      deck.addEventListener('ended', () => {
        if (this.activeDeck === deckName) this.handleSongEnded();
      });
      deck.addEventListener('error', (e) => {
        if (this.activeDeck === deckName) this.handleAudioError(e);
      });
    };
    setupDeckListeners(this.deckA, 'A');
    setupDeckListeners(this.deckB, 'B');
    this.setupPipelineListeners();
  }

  setupPipelineListeners() {
    Pipeline.on(EVENTS.BIOMETRIC_UPDATE, (data) => {
        if (data && data.bpm) this.setHeartRate(data.bpm);
    });

    Pipeline.on(EVENTS.UI_PLAY_PAUSE, () => {
        if (this.isPlaying) this.pause();
        else this.play();
    });

    Pipeline.on(EVENTS.UI_NEXT_TRACK, () => {
        this.nextTrack();
    });

    Pipeline.on(EVENTS.UI_PREV_TRACK, () => {
        this.prevTrack();
    });

    Pipeline.on(EVENTS.UI_SEEK, (data) => {
        if (data && data.percent !== undefined) this.seek(data.percent);
    });

    Pipeline.on(EVENTS.UI_SET_TRACK, (data) => {
        if (data && data.track) this.setTrack(data.track);
    });

    Pipeline.on(EVENTS.UI_START_WORKOUT, () => {
        this.init();
    });
  }

  init() {
    if (this.audioCtx) return;
    
    try {
      this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume();
      }
      
      // Disable browser native pitch preservation so our custom DSP pitch shifters can control it
      this.deckA.preservesPitch = false;
      this.deckB.preservesPitch = false;
      this.deckA.webkitPreservesPitch = false;
      this.deckB.webkitPreservesPitch = false;
      this.deckA.mozPreservesPitch = false;
      this.deckB.mozPreservesPitch = false;

      // Create graph nodes
      this.sourceA = this.audioCtx.createMediaElementSource(this.deckA);
      this.sourceB = this.audioCtx.createMediaElementSource(this.deckB);
      
      this.pitchShifterA = new Jungle(this.audioCtx);
      this.pitchShifterB = new Jungle(this.audioCtx);
      
      this.filterA = this.audioCtx.createBiquadFilter();
      this.filterB = this.audioCtx.createBiquadFilter();
      
      this.gainA = this.audioCtx.createGain();
      this.gainB = this.audioCtx.createGain();
      
      this.analyserNode = this.audioCtx.createAnalyser();
      
      // Set initial values
      this.filterA.type = 'lowpass';
      this.filterA.frequency.setValueAtTime(20000, this.audioCtx.currentTime);
      this.filterB.type = 'lowpass';
      this.filterB.frequency.setValueAtTime(20000, this.audioCtx.currentTime);
      
      this.gainA.gain.setValueAtTime(0.8, this.audioCtx.currentTime);
      this.gainB.gain.setValueAtTime(0.0, this.audioCtx.currentTime);
      this.analyserNode.fftSize = 256;
      
      // Connections: static paths from Filter onwards
      this.filterA.connect(this.gainA);
      this.gainA.connect(this.analyserNode);
      
      this.filterB.connect(this.gainB);
      this.gainB.connect(this.analyserNode);
      
      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.setValueAtTime(0.8, this.audioCtx.currentTime); // default to 80% volume
      
      this.analyserNode.connect(this.masterGain);
      this.masterGain.connect(this.audioCtx.destination);
      
      // Dynamic route initialization (default to bypassed for standard speed)
      this.connectDeckNodes('A', false);
      this.connectDeckNodes('B', false);
      
      this.log("AI DJ Engine dual-deck independent filter mixer initialized.", "system");
    } catch (e) {
      this.log("Failed to initialize Web Audio API: " + e.message, "warn");
    }
  }

  // Deck State Accessors
  getActiveDeck() {
    return this.activeDeck === 'A' ? this.deckA : this.deckB;
  }
  
  getInactiveDeck() {
    return this.activeDeck === 'A' ? this.deckB : this.deckA;
  }

  getActiveGain() {
    return this.activeDeck === 'A' ? this.gainA : this.gainB;
  }

  getInactiveGain() {
    return this.activeDeck === 'A' ? this.gainB : this.gainA;
  }

  getActiveFilter() {
    return this.activeDeck === 'A' ? this.filterA : this.filterB;
  }

  getInactiveFilter() {
    return this.activeDeck === 'A' ? this.filterB : this.filterA;
  }

  // Getter for compatibility with app.js
  get audioElement() {
    return this.getActiveDeck();
  }

  log(msg, type = "info") {
    this.onLog(msg, type);
  }

  updateTrackState(track) {
    if (!track) return;
    
    // Track previous song history
    this.previousTrackId = this.currentTrack ? this.currentTrack.id : null;
    this.currentTrack = track;
    this.currentZone = track.zone;
    
    // Record track in history
    if (track.id) {
      const index = this.playedHistory.indexOf(track.id);
      if (index !== -1) {
        this.playedHistory.splice(index, 1);
      }
      this.playedHistory.push(track.id);
      
      // Record energy in narrative arc history
      const trackEnergy = track.energy !== undefined ? track.energy : 0.5;
      this.recentEnergyHistory.push(trackEnergy);
      if (this.recentEnergyHistory.length > 6) {
        this.recentEnergyHistory.shift();
      }
      
      const tracksPool = window.TRACKS || [];
      const maxHistory = Math.max(4, tracksPool.length - 2); // Dynamic history size
      while (this.playedHistory.length > maxHistory) {
        this.playedHistory.shift();
      }
    }
    
    this.log(`AI DJ Brain State: Track transitioned to '${track.title}'. Previous was: '${this.previousTrackId || "None"}'. History: [${this.playedHistory.join(', ')}]`, "system");
  }

  setTrack(track) {
    this.init();
    this.updateDynamicSliceDurations();
    this.updateTrackState(track);
    
    this.isSynthFallbackActive = false;
    this.stopSynthFallback();
    
    this.log(`Loading track: ${track.title} by ${track.artist}`, "info");
    
    // Set audio element source of active deck
    const activeDeck = this.getActiveDeck();
    const activeGain = this.getActiveGain();
    const inactiveGain = this.getInactiveGain();
    const activeFilter = this.getActiveFilter();
    
    activeDeck.src = track.url;
    activeDeck.load();
    
    activeFilter.type = 'lowpass';
    activeFilter.frequency.setValueAtTime(20000, this.audioCtx.currentTime);
    
    activeGain.gain.setValueAtTime(0.8, this.audioCtx.currentTime);
    inactiveGain.gain.setValueAtTime(0.0, this.audioCtx.currentTime);
    
    const onMetadata = () => {
      activeDeck.removeEventListener('loadedmetadata', onMetadata);
      
      // Set initial cue point based on current heart rate pacing
      let startSec = 'intro';
      let jumpTime = 0;
      if (this.heartRate >= 125) {
        startSec = 'drop';
      } else if (this.heartRate >= 110) {
        startSec = 'verse';
      }
      
      jumpTime = this.getSectionStartFromTrack(track, startSec);
      this.seekDeckToTime(activeDeck, jumpTime);
      this.trackPlayStartTime = jumpTime;
      
      // Add to played chunks history
      this.playedChunksHistory.push({ trackId: track.id, startTime: jumpTime });
      if (this.playedChunksHistory.length > 25) this.playedChunksHistory.shift();

      // Note: trackSessionCount is incremented in autoSwitchToTrack for transitions
      // Only increment here when setTrack is called directly (initial load / upload)
      if (!this.isTransitioning) {
        this.trackSessionCount[track.id] = (this.trackSessionCount[track.id] || 0) + 1;
      }
      
      this.currentSection = startSec;
      this.log(`Manual track load: Cueing '${track.title}' playhead to ${startSec.toUpperCase()} section at ${jumpTime}s to match ${this.heartRate} BPM pacing.`, "ai");
      
      // Lazy trigger dynamic AI analysis of this track
      this.lazyAnalyzeTrack(track);
      
      this.updatePlaybackRate();
      this.onStateChange();
    };
    
    activeDeck.addEventListener('loadedmetadata', onMetadata);
  }

  handleAudioError(e) {
    this.log(`Network audio fetch failed or blocked (CORS). Activating AI Procedural Synth Fallback.`, "warn");
    this.activateSynthFallback();
  }

  seekDeckToTime(deck, time) {
    if (!deck) return;
    try {
      if (deck.readyState >= 1) {
        deck.currentTime = time;
      } else {
        const onMetadata = () => {
          deck.removeEventListener('loadedmetadata', onMetadata);
          try {
            deck.currentTime = time;
          } catch (err) {
            this.log(`Deferred seek to ${time}s failed: ${err.message}`, "warn");
          }
        };
        deck.addEventListener('loadedmetadata', onMetadata);
      }
    } catch (e) {
      this.log(`Immediate seek to ${time}s failed: ${e.message}`, "warn");
    }
  }
  connectDeckNodes(deckName, useDSP) {
    const source = deckName === 'A' ? this.sourceA : this.sourceB;
    const shifter = deckName === 'A' ? this.pitchShifterA : this.pitchShifterB;
    const filter = deckName === 'A' ? this.filterA : this.filterB;
    const currentActiveKey = deckName === 'A' ? 'dspActiveA' : 'dspActiveB';
    
    if (!source || !shifter || !filter) return;
    if (this[currentActiveKey] === useDSP) return;
    
    this[currentActiveKey] = useDSP;
    this.log(`Dynamic DSP: Re-routing Deck ${deckName} (pitch-shifter: ${useDSP ? "ENGAGED" : "BYPASSED"})`, "system");
    
    try {
      source.disconnect();
      shifter.output.disconnect();
    } catch (e) {
      // Ignore
    }
    
    if (useDSP) {
      source.connect(shifter.input);
      shifter.output.connect(filter);
    } else {
      source.connect(filter);
    }
  }
  play() {
    this.init();
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    
    if (this.isSynthFallbackActive) {
      this.isPlaying = true;
      this.startSynthLoop();
      this.log("Procedural synthesizer started playing.", "system");
    } else {
      this.getActiveDeck().play().then(() => {
        this.isPlaying = true;
        this.log("Music playback started.", "info");
        this.onStateChange();
      }).catch(err => {
        this.log("Playback failed. Re-trying with synth fallback... " + err.message, "warn");
        this.activateSynthFallback();
        this.isPlaying = true;
        this.startSynthLoop();
        this.onStateChange();
      });
    }
  }

  pause() {
    this.isPlaying = false;
    if (this.isSynthFallbackActive) {
      this.stopSynthFallback();
      this.log("Procedural synthesizer paused.", "info");
    } else {
      this.getActiveDeck().pause();
      this.log("Music playback paused.", "info");
    }
    this.onStateChange();
  }

  getNormalizedSections(track) {
    if (!track || !track.sections) return [];
    if (Array.isArray(track.sections)) return track.sections;
    
    const sec = track.sections;
    return Object.keys(sec).map(key => ({
      name: key,
      type: key,
      start: sec[key].start,
      end: sec[key].end,
      label: sec[key].label || key,
      energy: sec[key].energy || 0.5
    })).sort((a, b) => a.start - b.start);
  }

  getSectionStartFromTrack(track, type) {
    const sections = this.getNormalizedSections(track);
    const match = sections.find(s => s.type === type || s.name.startsWith(type));
    return match ? match.start : 0;
  }

  hasUpcomingMatchingSection(time, targetEnergy) {
    const sections = this.getNormalizedSections(this.currentTrack);
    const upcoming = sections.filter(s => s.start > time + 5.0);
    return upcoming.some(s => Math.abs(s.energy - targetEnergy) <= 0.20);
  }

  updateDynamicSliceDurations() {
    if (this.heartRate >= 145) {
      // Peak Zone: Play longer (60s to 120s) if the song fits, with a 30s minimum floor
      this.targetSliceDuration = 60;
      this.maxTrackPlayDuration = 120;
    } else if (this.heartRate >= 110) {
      // Cardio Zone: Balanced mixing (90s to 180s slices)
      this.targetSliceDuration = 90;
      this.maxTrackPlayDuration = 180;
    } else {
      // Warmup/Recovery: Flow state. Play long/full songs (3-4 minutes)
      this.targetSliceDuration = 180;
      this.maxTrackPlayDuration = 240;
    }
  }

  getZoneForBpm(bpm) {
    if (bpm >= 145) return 'peak';
    if (bpm >= 110) return 'cardio';
    return 'warmup';
  }

  getHysteresisZone(bpm, currentZone) {
    if (currentZone === 'warmup') {
      if (bpm >= 115) return 'cardio'; // 110 + 5
    } else if (currentZone === 'cardio') {
      if (bpm >= 150) return 'peak';   // 145 + 5
      if (bpm < 105) return 'warmup';  // 110 - 5
    } else if (currentZone === 'peak') {
      if (bpm < 140) return 'cardio';  // 145 - 5
    }
    return currentZone;
  }

  predictFutureHeartRate(secondsAhead) {
    if (this.hrHistory.length < 2) return this.heartRate;
    
    const t0 = this.hrHistory[0].timestamp;
    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    const N = this.hrHistory.length;
    
    for (const h of this.hrHistory) {
      const x = (h.timestamp - t0) / 1000;
      const y = h.bpm;
      sumX += x;
      sumY += y;
      sumXY += x * y;
      sumXX += x * x;
    }
    
    const denominator = (N * sumXX - sumX * sumX);
    if (Math.abs(denominator) < 1e-6) return this.heartRate;
    
    const m = (N * sumXY - sumX * sumY) / denominator; // slope (bpm/sec)
    const c = (sumY - m * sumX) / N;
    
    const currentRelTime = (Date.now() - t0) / 1000;
    const predictedBpm = m * (currentRelTime + secondsAhead) + c;
    return Math.max(50, Math.min(220, predictedBpm));
  }

  preSelectCandidatesForZone(zone, bpm) {
    const tracksPool = window.TRACKS || [];
    if (tracksPool.length === 0) return;
    
    const currentId = this.currentTrack ? this.currentTrack.id : null;
    const prevId = this.previousTrackId;
    let available = tracksPool.filter(t => t.id !== currentId && t.id !== prevId && !this.playedHistory.includes(t.id));
    if (available.length === 0) {
      available = tracksPool.filter(t => t.id !== currentId && t.id !== prevId);
    }
    if (available.length === 0) available = tracksPool;
    
    const targetEnergy = zone === 'peak' ? 0.95 : (zone === 'cardio' ? 0.75 : 0.45);
    const playSection = zone === 'peak' ? 'drop' : (zone === 'cardio' ? 'verse' : 'intro');
    
    const getMatchScoreForPrediction = (t) => {
      const normalizedSecs = this.getNormalizedSections(t);
      const matchedSec = normalizedSecs.find(s => s.type === playSection);
      const sectionEnergy = matchedSec ? matchedSec.energy : (t.energy || 0.5);
      const effectiveBpm = this.getEffectiveBpm(t.id, t.bpm, bpm, playSection);
      const bpmDiff = Math.abs(effectiveBpm - bpm);
      const energyDiff = Math.abs(sectionEnergy - targetEnergy);
      
      const bpmScore = Math.min(100, (bpmDiff / 25) * 100);
      const energyScore = energyDiff * 100;
      
      let keyScore = 0.5;
      if (this.currentTrack && this.currentTrack.key && t.key) {
        keyScore = this.getHarmonicCompatibility(this.currentTrack.key, t.key);
      }
      const harmonicScore = (1.0 - keyScore) * 100;
      
      return (bpmScore * 0.4 + energyScore * 0.6) * 0.8 + (harmonicScore * 0.2);
    };
    
    available.sort((a, b) => getMatchScoreForPrediction(a) - getMatchScoreForPrediction(b));
    
    // Tag zone on candidates
    available.forEach(t => t.zone = zone);
    
    this.predictedCandidates = available.slice(0, 3);
    this.log(`Predictive DJ: Pre-selected 3 candidates for next zone '${zone.toUpperCase()}': ${this.predictedCandidates.map(t=>t.title).join(', ')}`, "ai");
    
    // Speculatively preload the top candidate on the inactive deck
    if (this.predictedCandidates[0]) {
      const inactiveDeck = this.getActiveDeck() === 'A' ? this.deckB : this.deckA;
      if (!inactiveDeck.src.includes(this.predictedCandidates[0].url)) {
        this.log(`Predictive DJ: Speculatively preloading '${this.predictedCandidates[0].title}' on inactive deck.`, "system");
        inactiveDeck.src = this.predictedCandidates[0].url;
        inactiveDeck.preload = "auto";
        inactiveDeck.load();
      }
    }
  }

  setHeartRate(bpm) {
    this.heartRate = bpm;
    this.updateDynamicSliceDurations();
    
    const now = Date.now();
    this.hrHistory.push({ bpm, timestamp: now });
    // Keep last 10 seconds of history
    this.hrHistory = this.hrHistory.filter(h => now - h.timestamp <= 10000);
    
    // Speculative pre-fetching based on 20-seconds ahead prediction
    const predictedBpm = this.predictFutureHeartRate(20);
    const predictedZone = this.getZoneForBpm(predictedBpm);
    if (predictedZone !== this.currentZone && this.lastPredictedZone !== predictedZone) {
      this.lastPredictedZone = predictedZone;
      this.preSelectCandidatesForZone(predictedZone, predictedBpm);
    }
    
    // Determine potential target zone using hysteresis buffers
    const targetZone = this.getHysteresisZone(bpm, this.currentZone);
    
    // Zone stabilization (dwell time of 3 seconds)
    if (this.isPlaying && targetZone !== this.currentZone && !this.isTransitioning) {
      if (!this.zoneChangeStartTime || this.potentialZone !== targetZone) {
        this.zoneChangeStartTime = now;
        this.potentialZone = targetZone;
        this.log(`Heart rate zone change detected: '${this.currentZone.toUpperCase()}' -> '${targetZone.toUpperCase()}' (${bpm} BPM). Stabilizing...`, "system");
      } else {
        const dwellTime = (now - this.zoneChangeStartTime) / 1000;
        if (dwellTime >= 3.0) {
          const nextZone = this.potentialZone;
          this.log(`Heart rate zone boundary crossed and stabilized! Transitioning: '${this.currentZone.toUpperCase()}' -> '${nextZone.toUpperCase()}' (${bpm} BPM).`, "ai");
          this.currentZone = nextZone;
          this.zoneChangeStartTime = null;
          this.potentialZone = null;
          
          // Check if we have a speculatively preloaded candidate matching the next zone
          let preloadedTrack = null;
          if (this.predictedCandidates && this.predictedCandidates.length > 0) {
            const topCandidate = this.predictedCandidates[0];
            const inactiveDeck = this.getActiveDeck() === 'A' ? this.deckB : this.deckA;
            if (topCandidate.zone === nextZone && inactiveDeck.src.includes(topCandidate.url)) {
              preloadedTrack = topCandidate;
            }
          }
          
          if (preloadedTrack) {
            this.log(`Predictive DJ: Transitioning instantly to preloaded candidate '${preloadedTrack.title}' for zone '${nextZone.toUpperCase()}'.`, "ai");
            this.autoSwitchToTrack(preloadedTrack, nextZone, true);
          } else {
            this.autoSwitchToZone(nextZone, bpm);
          }
          return;
        }
      }
    } else {
      // Reset stabilization timers if heart rate falls back to current zone
      this.zoneChangeStartTime = null;
      this.potentialZone = null;
    }
    
    this.updatePlaybackRate();
    
    // Check for internal pacing adjustments within the same track (Intra-song transitions)
    if (this.isPlaying && !this.isTransitioning) {
      this.checkIntraSongPacing(bpm);
      this.checkDynamicEnergyMismatch();
      this.checkTempoMismatch();
    }
    
    // Fallback direct section cues — re-check isTransitioning here because the calls above
    // may have synchronously set it (triggerDropTransition sets it immediately)
    if (this.isPlaying && !this.isTransitioning) {
      if (bpm >= 145 && this.currentSection !== 'drop') {
        this.log(`Heart rate at peak (${bpm} BPM). AI DJ triggering Drop Transition!`, "ai");
        this.triggerDropTransition();
      } else if (bpm <= 95 && this.currentSection !== 'cooldown') {
        this.log(`Heart rate in recovery (${bpm} BPM). AI DJ transitioning to Cooldown.`, "ai");
        this.triggerCooldownTransition();
      }
    }
  }

  getCombinedMatchScore(t, targetBpm, targetEnergy, playSection, varietyPenalty = 0) {
    // 1. Biometric Proximity (BPM score + Energy score)
    const effectiveBpm = this.getEffectiveBpm(t.id, t.bpm, targetBpm, playSection);
    const bpmDiff = Math.abs(effectiveBpm - targetBpm);
    const bpmScore = Math.min(100, (bpmDiff / 25) * 100);
    
    let bestChunkDiff = 1.0;
    if (t.chunks && t.chunks.length > 0) {
      for (const c of t.chunks) {
        const isPlayed = this.playedChunksHistory.some(h => h.trackId === t.id && h.startTime === c.startTime);
        if (isPlayed) continue;
        const diff = Math.abs(c.vector[0] - targetEnergy);
        if (diff < bestChunkDiff) bestChunkDiff = diff;
      }
    } else {
      const normalizedSecs = this.getNormalizedSections(t);
      const matchedSec = normalizedSecs.find(s => s.type === playSection);
      const sectionEnergy = matchedSec ? matchedSec.energy : (t.energy || 0.5);
      bestChunkDiff = Math.abs(sectionEnergy - targetEnergy);
    }
    const energyScore = bestChunkDiff * 100;
    const bioScore = (bpmScore * 0.4) + (energyScore * 0.6); // 50% weight total
    
    // 2. Spectral Similarity (Cosine similarity against current chunk)
    const activeDeck = this.getActiveDeck();
    let currentChunk = null;
    if (this.currentTrack && this.currentTrack.chunks && this.currentTrack.chunks.length > 0 && activeDeck) {
      const time = activeDeck.currentTime;
      currentChunk = this.currentTrack.chunks.find(c => time >= c.startTime && time < c.endTime) || this.currentTrack.chunks[this.currentTrack.chunks.length - 1];
    }
    
    let maxSim = 0.5; // neutral default
    if (currentChunk && t.chunks && t.chunks.length > 0) {
      const srcChunks = this.currentTrack ? this.currentTrack.chunks : [];
      const curExpanded = this.getExpandedVector(currentChunk, srcChunks);
      for (const c of t.chunks) {
        const cExpanded = this.getExpandedVector(c, t.chunks);
        const sim = this.cosineSimilarity(curExpanded, cExpanded);
        if (sim > maxSim) maxSim = sim;
      }
    }
    const spectralScore = (1.0 - maxSim) * 100; // 30% weight total
    
    // 3. Harmonic Key Compatibility
    const key1 = this.getTrackKey(this.currentTrack ? this.currentTrack.id : null);
    const key2 = this.getTrackKey(t.id);
    const keyScore = this.getHarmonicCompatibility(key1, key2);
    const harmonicScore = (1.0 - keyScore) * 100; // 20% weight total
    
    // 4. Narrative Arc Energy Variety Penalty
    let energyVarietyPenalty = 0;
    if (this.recentEnergyHistory.length >= 3) {
      const last3AreHigh = this.recentEnergyHistory.slice(-3).every(e => e >= 0.8);
      const tEnergy = t.energy !== undefined ? t.energy : 0.5;
      if (last3AreHigh && tEnergy >= 0.8) {
        energyVarietyPenalty = 20; // 20 points penalty to the total score to favor build/release tracks
      }
    }
    
    // 5. User Taste Profile Bias
    let tasteBias = 0;
    if (this.tasteProfile && this.tasteProfile.genres) {
      const genre = t.genre || 'unknown';
      const rating = this.tasteProfile.genres[genre] || 0;
      if (rating > 0) {
        tasteBias = -Math.min(10, rating * 1.5); // Boost: reduces score (highly desired)
      } else if (rating < 0) {
        tasteBias = Math.min(15, Math.abs(rating) * 2.5); // Penalty: increases score (undesired)
      }
    }
    
    return (bioScore * 0.5) + (spectralScore * 0.3) + (harmonicScore * 0.2) + varietyPenalty + energyVarietyPenalty + tasteBias;
  }

  autoSwitchToZone(targetZone, bpm) {
    const tracksPool = window.TRACKS || [];
    if (tracksPool.length === 0) return;
    
    // Filter out current track and immediate previous track (strict No-Prev-Song clause)
    const currentId = this.currentTrack ? this.currentTrack.id : null;
    const prevId = this.previousTrackId;
    let candidates = tracksPool.filter(t => t.id !== currentId && t.id !== prevId);
    if (candidates.length === 0) candidates = tracksPool;
    
    // 3. Try to find candidates that have NOT been played recently (not in playedHistory)
    let freshCandidates = candidates.filter(t => !this.playedHistory.includes(t.id));
    if (freshCandidates.length === 0) freshCandidates = candidates;
    
    const targetEnergy = targetZone === 'peak' ? 0.95 : (targetZone === 'cardio' ? 0.75 : 0.45);
    const targetSection = targetZone === 'peak' ? 'drop' : (targetZone === 'cardio' ? 'verse' : 'intro');
    
    const getMatchScore = (t) => {
      const historyIndex = this.playedHistory.indexOf(t.id);
      const varietyPenalty = historyIndex !== -1 ? (historyIndex / this.playedHistory.length) * 20 : 0;
      return this.getCombinedMatchScore(t, bpm, targetEnergy, targetSection, varietyPenalty);
    };
    
    let targetTrack = null;
    if (freshCandidates.length > 0) {
      freshCandidates.sort((a, b) => getMatchScore(a) - getMatchScore(b));
      targetTrack = freshCandidates[0];
    } else {
      candidates.sort((a, b) => {
        const idxA = this.playedHistory.indexOf(a.id);
        const idxB = this.playedHistory.indexOf(b.id);
        return idxA - idxB;
      });
      targetTrack = candidates[0];
    }
    
    if (targetTrack) {
      this.autoSwitchToTrack(targetTrack, targetZone, false); // False = automatic transition
    } else {
      this.log(`No suitable track found for zone '${targetZone}'.`, "warn");
      this.updatePlaybackRate();
    }
  }

  autoSwitchToTrack(targetTrack, targetZone, isManual = false, styleOverride = null) {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    
    this.init(); // Ensure audioCtx is initialized
    
    const crossfadeTime = isManual ? 8.0 : 15.0; // Slower, extended crossfade (8s for manual, 15s for auto)
    
    // Choose a different DJ transition style each time to keep the mix dynamic
    const styles = ['filter_sweep', 'tempo_slam', 'echo_out', 'bass_cut', 'tape_stop', 'pitch_riser', 'dramatic_swell'];
    const style = styleOverride || (() => {
      const availableStyles = styles.filter(s => s !== this.lastTransitionStyle);
      return availableStyles[Math.floor(Math.random() * availableStyles.length)];
    })();
    this.lastTransitionStyle = style;

    // Record transition history and schedule post-transition cardiac feedback check
    const fromId = this.currentTrack ? this.currentTrack.id : null;
    const toId = targetTrack.id;
    const initialHr = this.heartRate;
    const transitionLog = {
      style,
      fromTrackId: fromId,
      toTrackId: toId,
      hrAtTransition: initialHr,
      hrDelta: 0,
      genre: targetTrack.genre
    };
    this.transitionHistoryLog.push(transitionLog);
    if (this.transitionHistoryLog.length > 10) {
      this.transitionHistoryLog.shift();
    }
    
    // Post-transition cardiac feedback (30 seconds later)
    setTimeout(() => {
      const currentHr = this.heartRate;
      const hrDelta = currentHr - initialHr;
      transitionLog.hrDelta = hrDelta;
      
      // Update taste profile based on heart rate response!
      // If heart rate goes up or stays high for a high-intensity transition, it's a positive response!
      const isPositive = hrDelta >= 0;
      
      // Update style rating
      if (!this.tasteProfile.styles[style]) this.tasteProfile.styles[style] = 0;
      this.tasteProfile.styles[style] += isPositive ? 1 : -1;
      
      // Update genre rating
      const genre = targetTrack.genre || 'unknown';
      if (!this.tasteProfile.genres[genre]) this.tasteProfile.genres[genre] = 0;
      this.tasteProfile.genres[genre] += isPositive ? 1 : -1;
      
      this.log(`AI DJ Taste Feedback: Transition style '${style}' / genre '${genre}' received cardiac delta of ${hrDelta} BPM (Rating: Style=${this.tasteProfile.styles[style]}, Genre=${this.tasteProfile.genres[genre]}).`, "system");
    }, 30000);
    
    this.log(`AI DJ TRANSITION STYLE: Engaging '${style.toUpperCase()}' (${crossfadeTime}s crossfade) connecting current track to '${targetTrack.title}'`, "transition");
    
    // Trigger Watch Haptic Vibration
    if (window.dispatchEvent) {
      window.dispatchEvent(new CustomEvent('ai-dj-vibrate', { detail: { duration: 1200 } }));
    }
    
    const now = this.audioCtx.currentTime;
    
    if (this.isSynthFallbackActive) {
      this.updateTrackState(targetTrack);
      this.synthesizeRiser(1.2, () => {
        // Update section based on heart rate intensity
        if (this.heartRate >= 125) {
          this.currentSection = 'drop';
          this.synthesizeBassDropImpact();
        } else if (this.heartRate >= 110) {
          this.currentSection = 'verse';
        } else {
          this.currentSection = 'intro';
        }
        
        this.synthStep = 0;
        this.isTransitioning = false;
        this.updatePlaybackRate();
        this.log(`Generative synth adapted to track: ${targetTrack.title}`, "system");
        this.onStateChange();
      });
    } else {
      const activeDeck = this.getActiveDeck();
      const inactiveDeck = this.getInactiveDeck();
      const activeGain = this.getActiveGain();
      const inactiveGain = this.getInactiveGain();
      const activeFilter = this.getActiveFilter();
      const inactiveFilter = this.getInactiveFilter();
      
      // Set safety timeout to prevent permanent transition lockups (e.g. 404 errors)
      const transitionTimeoutId = setTimeout(() => {
        if (this.isTransitioning) {
          this.log(`Transition to '${targetTrack.title}' timed out (loadedmetadata did not fire in 8s). Cancelling transition.`, "warn");
          this.isTransitioning = false;
          inactiveDeck.removeEventListener('loadedmetadata', onMetadataLoaded);
          inactiveDeck.removeEventListener('error', onMetadataError);
        }
      }, 8000);

      const onMetadataError = (e) => {
        clearTimeout(transitionTimeoutId);
        this.log(`Failed to load audio for '${targetTrack.title}' (404 Not Found or format unsupported). Cancelling transition.`, "warn");
        this.isTransitioning = false;
        inactiveDeck.removeEventListener('loadedmetadata', onMetadataLoaded);
        inactiveDeck.removeEventListener('error', onMetadataError);
      };

      // Load target track on the inactive deck
      inactiveDeck.src = targetTrack.url;
      inactiveDeck.load();
      
      this.lazyAnalyzeTrack(targetTrack);
      
      const onMetadataLoaded = async () => {
        clearTimeout(transitionTimeoutId);
        inactiveDeck.removeEventListener('loadedmetadata', onMetadataLoaded);
        inactiveDeck.removeEventListener('error', onMetadataError);
        
        // Logical section starting point based on heart rate intensity & play count rotation
        let startSec = 'intro';
        let jumpTime = 0;
        let crossfadeStyle = style; // May be overridden by Gemini
        
        // Register play count (single source of truth; setTrack skips during transitions)
        this.trackSessionCount[targetTrack.id] = (this.trackSessionCount[targetTrack.id] || 0) + 1;
        const playCount = this.trackSessionCount[targetTrack.id];
        const rotation = playCount % 3;
        const getSectionStart = (type) => this.getSectionStartFromTrack(targetTrack, type);
        
        // ── STAGE 2: GEMINI AI BRAIN (Latency-Hedged Calling) ───────────────────────
        let geminiResult = null;
        let cosineMatch = null;
        
        // Start Gemini request and local cosine match concurrently
        const geminiPromise = this.askGeminiForBestChunk(targetTrack, activeDeck.currentTime);
        const localPromise = (async () => {
          return this.findBestChunkByCosine(targetTrack, activeDeck.currentTime);
        })();
        
        try {
          // Use Promise.race with a hard timeout of 600ms
          geminiResult = await Promise.race([
            geminiPromise,
            new Promise((_, reject) => setTimeout(() => reject(new Error("Hedge timeout")), 600))
          ]);
          
          // Gating: check confidence score (must be >= 0.65)
          if (geminiResult && geminiResult.confidence < 0.65) {
            this.log(`[GEMINI] Confidence score (${geminiResult.confidence}) under threshold 0.65. Falling back to local cosine.`, "warn");
            geminiResult = null;
          }
        } catch (e) {
          this.log(`[GEMINI] Call hedged or timed out (${e.message}). Using local cosine matching.`, "warn");
        }
        
        if (geminiResult) {
          jumpTime       = geminiResult.jumpTime;
          startSec       = this.getSectionTypeAtTime(targetTrack, jumpTime);
          crossfadeStyle = geminiResult.transitionStyle || crossfadeStyle;
          
          // Dispatch live reasoning update event for UI transparency
          if (window.dispatchEvent) {
            window.dispatchEvent(new CustomEvent('ai-dj-reasoning', {
              detail: {
                from: this.currentTrack ? this.currentTrack.title : 'None',
                to: targetTrack.title,
                style: crossfadeStyle,
                reason: geminiResult.reason
              }
            }));
          }
          this.log(`[GEMINI] → '${targetTrack.title}' t=${jumpTime.toFixed(1)}s §=${startSec} style=${crossfadeStyle.toUpperCase()} | ${geminiResult.reason}`, "ai");
        } else {
          // ── FALLBACK A: cosine similarity over chunk embeddings ──────────────────
          cosineMatch = await localPromise;
          if (cosineMatch) {
            jumpTime = cosineMatch.startTime;
            startSec = this.getSectionTypeAtTime(targetTrack, jumpTime);
            // Apply fallback style policy matching guideline families
            crossfadeStyle = this.getStyleForMismatch(this.currentTrack, targetTrack, startSec);
            
            if (window.dispatchEvent) {
              window.dispatchEvent(new CustomEvent('ai-dj-reasoning', {
                detail: {
                  from: this.currentTrack ? this.currentTrack.title : 'None',
                  to: targetTrack.title,
                  style: crossfadeStyle,
                  reason: `Local matching: aligned by beat phase & audio momentum.`
                }
              }));
            }
            this.log(`[EMBED] Cosine match → '${targetTrack.title}' t=${jumpTime.toFixed(1)}s (sim=${cosineMatch.similarity.toFixed(3)}) using style=${crossfadeStyle.toUpperCase()}`, "ai");
          } else {
            // ── FALLBACK B: section-table rotation (legacy) ────────────────────────
            if (this.heartRate >= 125) {
              if (rotation === 1)      { startSec = 'drop';     jumpTime = getSectionStart('drop'); }
              else if (rotation === 2) { startSec = 'verse';    jumpTime = getSectionStart('verse'); }
              else                     { startSec = 'intro';    jumpTime = getSectionStart('intro'); }
            } else if (this.heartRate >= 110) {
              if (rotation === 1)      { startSec = 'verse';    jumpTime = getSectionStart('verse'); }
              else if (rotation === 2) { startSec = 'drop';     jumpTime = getSectionStart('drop'); }
              else                     { startSec = 'intro';    jumpTime = getSectionStart('intro'); }
            } else {
              if (rotation === 1)      { startSec = 'intro';    jumpTime = getSectionStart('intro'); }
              else if (rotation === 2) { startSec = 'verse';    jumpTime = getSectionStart('verse'); }
              else                     { startSec = 'cooldown'; jumpTime = getSectionStart('cooldown'); }
            }
          }
        }
        
        this.seekDeckToTime(inactiveDeck, jumpTime);
        this.trackPlayStartTime = jumpTime; // Reset slice start reference
        
        // Add to played chunks history to prevent repeats
        this.playedChunksHistory.push({ trackId: targetTrack.id, startTime: jumpTime });
        if (this.playedChunksHistory.length > 25) this.playedChunksHistory.shift();
        
        // Match playbackRate immediately on load
        const effectiveBpm = this.getEffectiveBpm(targetTrack.id, targetTrack.bpm, this.heartRate, startSec);
        let rate = this.heartRate / effectiveBpm;
        rate = Math.max(0.80, Math.min(1.55, rate)); // Relaxed clamping to 0.80 - 1.55 to allow wider tempo matching
        const inactiveDeckName = this.activeDeck === 'A' ? 'B' : 'A';
        const useDSP = this.stretchEngineMode === 'dsp' && Math.abs(rate - 1.0) >= 0.01;
        this.connectDeckNodes(inactiveDeckName, useDSP);
        
        const preservesPitch = this.stretchEngineMode === 'native';
        inactiveDeck.preservesPitch = preservesPitch;
        inactiveDeck.webkitPreservesPitch = preservesPitch;
        inactiveDeck.mozPreservesPitch = preservesPitch;
        
        inactiveDeck.playbackRate = rate;
        if (useDSP) {
          this.updatePitchShifterForDeck(inactiveDeckName, rate);
        }
        
        // Silence inactive deck before play
        inactiveGain.gain.setValueAtTime(0.001, this.audioCtx.currentTime);
        
        // Open inactive filter initially unless styling overrides
        inactiveFilter.type = 'lowpass';
        inactiveFilter.frequency.setValueAtTime(20000, this.audioCtx.currentTime);
        
        inactiveDeck.play().then(() => {
          this.seekDeckToTime(inactiveDeck, jumpTime); // Force cue again inside resolution to ensure browser respects it
          this.log(`AI DJ: Deck ${this.activeDeck === 'A' ? 'B' : 'A'} started at ${startSec.toUpperCase()} · style: [${crossfadeStyle.toUpperCase()}]`, "transition");
          // Use Gemini-chosen style if available
          const style = crossfadeStyle;
          
          const fadeNow = this.audioCtx.currentTime;
          
          // Apply animation styles depending on DJ mix choice
          if (style === 'filter_sweep') {
            // --- STYLE 1: FILTER SWEEP CROSSFADE ---
            // Outgoing deck high-passed to remove bass progressively
            activeFilter.type = 'highpass';
            activeFilter.frequency.cancelScheduledValues(fadeNow);
            activeFilter.frequency.setValueAtTime(80, fadeNow);
            activeFilter.frequency.exponentialRampToValueAtTime(3000, fadeNow + crossfadeTime);
            
            this.applyEqualPowerFade(activeGain.gain, activeGain.gain.value, 0.0, fadeNow, crossfadeTime);
            
            // Incoming deck low-passed to introduce melody first, opening up fully by the end
            inactiveFilter.type = 'lowpass';
            inactiveFilter.frequency.cancelScheduledValues(fadeNow);
            inactiveFilter.frequency.setValueAtTime(200, fadeNow);
            inactiveFilter.frequency.exponentialRampToValueAtTime(20000, fadeNow + crossfadeTime);
            
            this.applyEqualPowerFade(inactiveGain.gain, 0.0, 0.8, fadeNow, crossfadeTime);
            
          } else if (style === 'tempo_slam') {
            // --- STYLE 2: TEMPO SLAM MIX ---
            // Speed transition: smoothly slide old track rate to target rate over crossfade window
            const targetRate = rate;
            
            if (this.activeTransitionInterval) clearInterval(this.activeTransitionInterval);
            
            // Web Audio parameter simulation using JS timer intervals since playbackRate isn't an AudioParam
            const startTime = Date.now();
            const startRate = activeDeck.playbackRate;
            const slamInterval = setInterval(() => {
              const elapsed = (Date.now() - startTime) / 1000;
              if (elapsed >= crossfadeTime) {
                clearInterval(slamInterval);
              } else {
                const ratio = elapsed / crossfadeTime;
                const r = startRate + (targetRate - startRate) * ratio;
                activeDeck.playbackRate = r;
                this.updatePitchShifterForDeck(this.activeDeck, r);
              }
            }, 50);
            this.activeTransitionInterval = slamInterval;
            
            this.applyEqualPowerFade(activeGain.gain, activeGain.gain.value, 0.0, fadeNow, crossfadeTime);
            this.applyEqualPowerFade(inactiveGain.gain, 0.0, 0.8, fadeNow, crossfadeTime);
            
          } else if (style === 'echo_out') {
            // --- STYLE 3: ECHO DELAY FADE ---
            // Programmatic beat-matched echo pulses on outgoing deck
            const outgoingBpm = this.currentTrack ? this.currentTrack.bpm * this.playbackRate : this.heartRate;
            const beatDuration = 60 / outgoingBpm;
            
            activeGain.gain.cancelScheduledValues(fadeNow);
            activeGain.gain.setValueAtTime(activeGain.gain.value, fadeNow);
            
            let echoTime = 0;
            let currentVolume = activeGain.gain.value;
            while (echoTime < crossfadeTime - 0.2) {
              activeGain.gain.setValueAtTime(currentVolume, fadeNow + echoTime);
              activeGain.gain.exponentialRampToValueAtTime(currentVolume * 0.15, fadeNow + echoTime + (beatDuration * 0.55));
              echoTime += beatDuration;
              currentVolume *= 0.65; // decay volume
            }
            this.applyEqualPowerFade(activeGain.gain, activeGain.gain.value, 0.0, fadeNow, crossfadeTime);
            
            // Low-pass filter sweeps down progressively to sound muffled/cavernous on echo tail
            activeFilter.type = 'lowpass';
            activeFilter.frequency.cancelScheduledValues(fadeNow);
            activeFilter.frequency.setValueAtTime(20000, fadeNow);
            activeFilter.frequency.exponentialRampToValueAtTime(200, fadeNow + crossfadeTime);
            
            this.applyEqualPowerFade(inactiveGain.gain, 0.0, 0.8, fadeNow, crossfadeTime);
            
          } else if (style === 'bass_cut') {
            // --- STYLE 4: BASS CUT (DROP SWAP) ---
            // High-pass filter inactive deck so only vocal/melodic highs mix in
            inactiveFilter.type = 'highpass';
            inactiveFilter.frequency.setValueAtTime(800, fadeNow);
            
            this.applyEqualPowerFade(activeGain.gain, activeGain.gain.value, 0.0, fadeNow, crossfadeTime);
            this.applyEqualPowerFade(inactiveGain.gain, 0.0, 0.8, fadeNow, crossfadeTime);
          } else if (style === 'tape_stop') {
            // --- STYLE 5: TAPE STOP EFFECT ---
            // Ramps outgoing deck playbackRate to near 0.05 over 3 seconds
            // Disable pitch preservation on the outgoing deck to let the speed ramp change pitch naturally
            this.connectDeckNodes(this.activeDeck, false);
            this.updatePitchShifterForDeck(this.activeDeck, 1.0);
            if (this.activeTransitionInterval) clearInterval(this.activeTransitionInterval);
            const steps = 30;
            const stepTime = 3000 / steps;
            let currentStep = 0;
            const startRate = activeDeck.playbackRate;
            const intervalId = setInterval(() => {
              currentStep++;
              const progress = currentStep / steps;
              if (activeDeck && activeDeck.play) {
                const targetVal = startRate - (startRate - 0.08) * progress;
                activeDeck.playbackRate = Math.max(0.08, Math.min(16.0, targetVal));
              }
              if (currentStep >= steps) {
                clearInterval(intervalId);
              }
            }, stepTime);
            this.activeTransitionInterval = intervalId;
            
            this.applyEqualPowerFade(activeGain.gain, activeGain.gain.value, 0.0, fadeNow, 3.0);
            
            // Fade in incoming deck
            this.applyEqualPowerFade(inactiveGain.gain, 0.0, 0.8, fadeNow, crossfadeTime);
          } else if (style === 'pitch_riser') {
            // --- STYLE 6: PITCH RISER ---
            // Ramps outgoing deck playbackRate up to 1.5x while highpassing it
            // Disable pitch preservation on the outgoing deck to let the speed ramp change pitch naturally
            this.connectDeckNodes(this.activeDeck, false);
            this.updatePitchShifterForDeck(this.activeDeck, 1.0);
            if (this.activeTransitionInterval) clearInterval(this.activeTransitionInterval);
            const steps = 40;
            const stepTime = 3000 / steps;
            let currentStep = 0;
            const startRate = activeDeck.playbackRate;
            const intervalId = setInterval(() => {
              currentStep++;
              const progress = currentStep / steps;
              if (activeDeck && activeDeck.play) {
                const targetVal = startRate + (1.5 - startRate) * progress;
                activeDeck.playbackRate = Math.max(0.08, Math.min(16.0, targetVal));
              }
              if (currentStep >= steps) {
                clearInterval(intervalId);
              }
            }, stepTime);
            this.activeTransitionInterval = intervalId;
            
            activeFilter.type = 'highpass';
            activeFilter.frequency.cancelScheduledValues(fadeNow);
            activeFilter.frequency.setValueAtTime(80, fadeNow);
            activeFilter.frequency.exponentialRampToValueAtTime(4000, fadeNow + 3.0);
            
            this.applyEqualPowerFade(activeGain.gain, activeGain.gain.value, 0.0, fadeNow, 3.0);
            
            // Fade in incoming deck
            this.applyEqualPowerFade(inactiveGain.gain, 0.0, 0.8, fadeNow, crossfadeTime);
          } else if (style === 'dramatic_swell') {
            // --- STYLE 7: DRAMATIC FILTER SWELL ---
            // Outgoing deck fades out quickly
            this.applyEqualPowerFade(activeGain.gain, activeGain.gain.value, 0.0, fadeNow, 3.0);
            
            // Incoming deck highpassed, then sweeps down to normal
            inactiveFilter.type = 'highpass';
            inactiveFilter.frequency.cancelScheduledValues(fadeNow);
            inactiveFilter.frequency.setValueAtTime(2000, fadeNow);
            inactiveFilter.frequency.exponentialRampToValueAtTime(20, fadeNow + 6.0);
            
            this.applyEqualPowerFade(inactiveGain.gain, 0.0, 0.8, fadeNow, 6.0);
          }
          
          // White noise riser during crossfade
          if (this.heartRate >= 125) {
            this.synthesizeRiser(crossfadeTime, () => {});
          }
          
          setTimeout(() => {
            // Pause the old deck once fully faded out
            activeDeck.pause();
            activeDeck.playbackRate = 1.0; // Reset speed of outgoing deck for clean preloads
            
            // Swap active deck reference
            this.updateTrackState(targetTrack);
            this.currentSection = startSec;
            const outgoingDeckName = this.activeDeck;
            this.activeDeck = this.activeDeck === 'A' ? 'B' : 'A';
            this.updatePitchShifterForDeck(outgoingDeckName, 1.0); // Reset outgoing pitch shifter
            this.isTransitioning = false;
            this.lastTransitionTime = Date.now() / 1000; // Record timestamp when transition completes
            this.updatePlaybackRate(); // Sync and clamp playbackRate to 0.90 minimum
            
            // Reset both filters to standard lowpass open (completes Bass Cut swap!)
            const resetNow = this.audioCtx.currentTime;
            this.filterA.frequency.cancelScheduledValues(resetNow);
            this.filterB.frequency.cancelScheduledValues(resetNow);
            this.filterA.type = 'lowpass';
            this.filterB.type = 'lowpass';
            this.filterA.frequency.setValueAtTime(20000, resetNow);
            this.filterB.frequency.setValueAtTime(20000, resetNow);
            
            if (this.heartRate >= 125) {
              this.synthesizeBassDropImpact();
            }
            
            this.log(`AI DJ: Successfully crossfaded to '${targetTrack.title}' using ${style.toUpperCase()}!`, "system");
            
            // Notify app controller that track has changed!
            if (window.dispatchEvent) {
              window.dispatchEvent(new CustomEvent('ai-dj-track-changed', { detail: { trackId: targetTrack.id } }));
            }
            this.onStateChange();
          }, crossfadeTime * 1000 + 100);
        }).catch(err => {
          this.log("Autoswap track playback failed. Shifting to synth fallback: " + err.message, "warn");
          this.activateSynthFallback();
          this.isTransitioning = false;
          this.updatePlaybackRate();
          this.onStateChange();
        });
      };
      
      inactiveDeck.addEventListener('loadedmetadata', onMetadataLoaded);
      inactiveDeck.addEventListener('error', onMetadataError);
    }
  }

  preloadNextTrack() {
    this.isPreloading = true;
    
    const tracksPool = window.TRACKS || [];
    const currentId = this.currentTrack ? this.currentTrack.id : null;
    const prevId = this.previousTrackId;
    
    // Use the same logic as nextTrack() but just to find the ID
    let available = tracksPool.filter(t => t.id !== currentId && t.id !== prevId && !this.playedHistory.includes(t.id));
    if (available.length === 0) available = tracksPool.filter(t => t.id !== currentId);
    
    const targetBpm = this.heartRate;
    const targetEnergy = targetBpm >= 145 ? 0.95 : (targetBpm >= 110 ? 0.75 : 0.45);
    const playSection = targetBpm >= 125 ? 'drop' : (targetBpm >= 110 ? 'verse' : 'intro');
    
    const getMatchScore = (t) => {
      return this.getCombinedMatchScore(t, targetBpm, targetEnergy, playSection);
    };
    
    available.sort((a, b) => getMatchScore(a) - getMatchScore(b));
    const candidates = available.slice(0, 3);
    let nextTrack;
    if (candidates.length > 0) {
      const rand = Math.random();
      if (rand < 0.60 || candidates.length === 1) {
        nextTrack = candidates[0];
      } else if (rand < 0.85 || candidates.length === 2) {
        nextTrack = candidates[1];
      } else {
        nextTrack = candidates[2];
      }
    } else {
      nextTrack = tracksPool[0];
    }
    this.preloadedTrack = nextTrack;
    
    if (nextTrack) {
      this.log(`AI DJ Predictive Loading: Pre-buffering '${nextTrack.title}' for upcoming transition.`, "system");
      const inactiveDeck = this.getInactiveDeck();
      inactiveDeck.src = nextTrack.url;
      inactiveDeck.preload = "auto";
      inactiveDeck.load();
      
      this.lazyAnalyzeTrack(nextTrack);
    }
  }

  nextTrack() {
    if (this.isTransitioning) {
      this.log("nextTrack() called but a transition is already in progress. Skipping.", "warn");
      return;
    }
    
    const activeDeck = this.getActiveDeck();
    if (activeDeck) {
      const playhead = activeDeck.currentTime;
      const elapsed = this.trackPlayStartTime !== undefined ? Math.abs(playhead - this.trackPlayStartTime) : playhead;
      if (elapsed < 30.0 && this.currentTrack) {
        this.log(`AI DJ Guard: Transition requested, but current track '${this.currentTrack.title}' has only played for ${Math.round(elapsed)}s. Enforcing 30s minimum play time.`, "system");
        return;
      }
    }
    this.log("AI DJ determining next best track...", "info");
    
    let targetZone = 'warmup';
    if (this.heartRate >= 145) {
      targetZone = 'peak';
    } else if (this.heartRate >= 110) {
      targetZone = 'cardio';
    }
    
    const tracksPool = window.TRACKS || [];
    if (tracksPool.length === 0) return;
    
    let nextTrack = this.preloadedTrack;
    
    if (!nextTrack) {
      this.log("AI DJ determining next best track...", "info");
      const currentId = this.currentTrack ? this.currentTrack.id : null;
      const prevId = this.previousTrackId;
      
      let available = tracksPool.filter(t => t.id !== currentId && t.id !== prevId && !this.playedHistory.includes(t.id));
      
      if (available.length === 0) {
        this.playedHistory = currentId ? [currentId] : [];
        if (prevId) this.playedHistory.push(prevId);
        available = tracksPool.filter(t => t.id !== currentId && t.id !== prevId);
      }
      
      if (available.length === 0) {
        available = tracksPool.filter(t => t.id !== currentId);
      }
      
      const targetBpm = this.heartRate;
      const targetEnergy = targetBpm >= 145 ? 0.95 : (targetBpm >= 110 ? 0.75 : 0.45);
      const playSection = targetBpm >= 125 ? 'drop' : (targetBpm >= 110 ? 'verse' : 'intro');
      
      const getMatchScore = (t) => {
        return this.getCombinedMatchScore(t, targetBpm, targetEnergy, playSection);
      };
      
      available.sort((a, b) => getMatchScore(a) - getMatchScore(b));
      
      const candidates = available.slice(0, 3);
      if (candidates.length > 0) {
        const rand = Math.random();
        if (rand < 0.60 || candidates.length === 1) {
          nextTrack = candidates[0];
        } else if (rand < 0.85 || candidates.length === 2) {
          nextTrack = candidates[1];
        } else {
          nextTrack = candidates[2];
        }
      } else {
        nextTrack = tracksPool[0];
      }
    }
    
    this.preloadedTrack = null;
    this.isPreloading = false;
    
    const targetBpm = this.heartRate;
    this.log(`AI DJ Recommendation: Selected next best track: '${nextTrack.title}' (Native: ${nextTrack.bpm} BPM, Target: ${targetBpm} BPM).`, "ai");
    this.autoSwitchToTrack(nextTrack, targetZone, true); // true = snappy manual skip
  }

  prevTrack() {
    if (this.isTransitioning) return;
    
    const activeDeck = this.getActiveDeck();
    if (activeDeck) {
      const playhead = activeDeck.currentTime;
      const elapsed = this.trackPlayStartTime !== undefined ? Math.abs(playhead - this.trackPlayStartTime) : playhead;
      if (elapsed < 30.0 && this.currentTrack) {
        this.log(`AI DJ Guard: Transition requested, but current track '${this.currentTrack.title}' has only played for ${Math.round(elapsed)}s. Enforcing 30s minimum play time.`, "system");
        return;
      }
    }
    
    this.log("User clicked Prev. AI DJ reverting to previous track...", "info");
    
    let targetZone = 'warmup';
    if (this.heartRate >= 145) {
      targetZone = 'peak';
    } else if (this.heartRate >= 110) {
      targetZone = 'cardio';
    }
    
    // If we have history, pop the previous track
    if (this.playedHistory.length >= 2) {
      // The current track is at the end of history, the previous track is before it
      const prevTrackId = this.playedHistory[this.playedHistory.length - 2];
      const tracksPool = window.TRACKS || [];
      const prevTrack = tracksPool.find(t => t.id === prevTrackId);
      
      if (prevTrack) {
        // Pop the current track from history so we backtrack cleanly.
        // updateTrackState (called inside autoSwitchToTrack) will re-add prevTrack at the end.
        this.playedHistory.pop();
        // Also pop the prevTrack entry so updateTrackState can re-add it fresh (avoids duplicate)
        if (this.playedHistory[this.playedHistory.length - 1] === prevTrackId) {
          this.playedHistory.pop();
        }
        this.log(`AI DJ backtrack: Reverting to '${prevTrack.title}' from history.`, "ai");
        this.autoSwitchToTrack(prevTrack, targetZone, true); // true = snappy manual skip
        return;
      }
    }
    
    // Fallback: if no history, restart the current section from its beginning
    this.log("No previous track history. Restarting current section...", "warn");
    this.triggerIntraSongSectionJump(this.currentSection);
  }

  seek(percent) {
    if (!this.currentTrack || this.isTransitioning) return;
    
    if (this.isSynthFallbackActive) {
      // In synth mode, we can adjust the synthStep to simulate seeking
      const totalSteps = 16;
      this.synthStep = Math.floor(percent * totalSteps);
      this.log(`Generative sequencer seeked to step: ${this.synthStep % 16}`, "system");
      this.onStateChange();
    } else if (this.audioElement && this.audioElement.duration) {
      const targetTime = percent * this.audioElement.duration;
      this.seekDeckToTime(this.getActiveDeck(), targetTime);
      // Reset play start time to seek location so elapsed slicing starts counting fresh
      this.trackPlayStartTime = targetTime;
      this.log(`User seeked playhead to: ${Math.round(targetTime)}s (${Math.round(percent * 100)}%)`, "info");
      this.onStateChange();
    }
  }

  handleSongEnded() {
    if (!this.currentTrack) return;
    this.log(`Track '${this.currentTrack.title}' ended. AI DJ crossfading to next track...`, "system");
    // Route through nextTrack() so the dual-deck crossfade system is used instead of a hard cut.
    // nextTrack() applies the same smart BPM/energy matching + autoSwitchToTrack crossfade.
    this.nextTrack();
  }

  checkIntraSongPacing(bpm) {
    if (!this.currentTrack || this.isTransitioning || this.isSynthFallbackActive) return;
    
    // Settling Buffer Guard: Wait 12 seconds after any song load or internal section jump
    const activeDeck = this.getActiveDeck();
    const playhead = activeDeck.currentTime;
    const elapsedSinceSongStart = this.trackPlayStartTime !== undefined ? Math.abs(playhead - this.trackPlayStartTime) : playhead;
    if (elapsedSinceSongStart < 12.0) {
      return; // Skip pacing checks to let the transition finish settling and allow playhead buffer to align
    }
    
    const time = this.getActiveDeck().currentTime;
    const secInfo = this.getCurrentSectionInfo(time);
    const currentEnergy = secInfo.energy || 0.5;
    const targetEnergy = this.getTargetEnergy(bpm);
    
    // Scan all defined sections in this track to find a better matching one
    const sections = this.getNormalizedSections(this.currentTrack);
    let bestSection = secInfo.name;
    let bestSectionType = secInfo.type;
    let bestMismatch = Math.abs(currentEnergy - targetEnergy);
    
    for (const s of sections) {
      if (s.name === secInfo.name) continue;
      const mismatch = Math.abs(s.energy - targetEnergy);
      
      // If another section offers an improvement of at least 0.20 energy mismatch gap
      if (mismatch < bestMismatch && (bestMismatch - mismatch) >= 0.20) {
        bestSection = s.name;
        bestSectionType = s.type;
        bestMismatch = mismatch;
      }
    }
    
    // If a better fitting section is found in the current song, jump to it internally!
    if (bestSection !== secInfo.name) {
      const bestSecInfo = sections.find(s => s.name === bestSection);
      this.log(`AI DJ Pacing Heuristic: Target energy is ${targetEnergy.toFixed(2)} for ${bpm} BPM. Current section '${secInfo.name}' energy is ${currentEnergy}, but section '${bestSection}' has energy ${bestSecInfo.energy}. Triggering internal section jump!`, "ai");
      
      // If the target section is the drop, use the drop transition (riser + crash) for impact
      if (bestSectionType === 'drop') {
        this.triggerDropTransition();
      } else if (bestSectionType === 'cooldown') {
        this.triggerCooldownTransition();
      } else {
        this.triggerIntraSongSectionJump(bestSection);
      }
    }
  }

  triggerIntraSongSectionJump(targetSection) {
    if (this.isTransitioning || !this.currentTrack) return;
    this.isTransitioning = true;
    
    const sections = this.getNormalizedSections(this.currentTrack);
    const match = sections.find(s => s.name === targetSection);
    const targetTime = match ? match.start : 0;
    
    this.log(`Executing internal transition: Routing to ${targetSection} cue point...`, "transition");
    
    const now = this.audioCtx.currentTime;
    
    if (this.isSynthFallbackActive) {
      this.currentSection = match ? match.type : targetSection;
      this.synthStep = 0;
      this.isTransitioning = false;
      this.onStateChange();
    } else {
      const activeDeck = this.getActiveDeck();
      const activeGain = this.getActiveGain();
      const activeFilter = this.getActiveFilter();
      
      // Smooth high-pass/low-pass filter sweep fade-out
      activeFilter.frequency.cancelScheduledValues(now);
      activeFilter.type = 'lowpass';
      activeFilter.frequency.setValueAtTime(20000, now);
      activeFilter.frequency.exponentialRampToValueAtTime(500, now + 0.8);
      
      this.applyEqualPowerFade(activeGain.gain, activeGain.gain.value || 0.8, 0.0, now, 0.8);
      
      setTimeout(() => {
        this.seekDeckToTime(activeDeck, targetTime);
        this.currentSection = match ? match.type : targetSection;
        
        const endNow = this.audioCtx.currentTime;
        activeFilter.frequency.cancelScheduledValues(endNow);
        activeFilter.frequency.setValueAtTime(500, endNow);
        activeFilter.frequency.exponentialRampToValueAtTime(20000, endNow + 0.8);
        
        this.applyEqualPowerFade(activeGain.gain, 0.0, 0.8, endNow, 0.8);
        
        this.isTransitioning = false;
        this.log(`Internal jump complete. Synced to '${targetSection}' section.`, "system");
        this.onStateChange();
      }, 900);
    }
  }

  getEffectiveBpm(trackId, trackBpm, targetBpm, currentSection = 'intro') {
    if (!trackBpm || !targetBpm) return trackBpm || 120;
    
    if (targetBpm >= 170) {
      return trackBpm;
    }
    
    const ratio = targetBpm / trackBpm;
    
    // Universal DJ Constraint: Double-time scaling (ratio >= 1.45) is strictly allowed ONLY during the song's drop section.
    // If the playhead wanders into the intro, verse, or cooldown, the effective BPM reverts to native, forcing an immediate mismatch switch.
    if (ratio >= 1.45 && currentSection !== 'drop') {
      return trackBpm;
    }
    
    // Check if target is close to double time (ratio >= 1.45)
    if (targetBpm / trackBpm >= 1.45) {
      return trackBpm * 2;
    }
    // Check if target is close to half time (ratio <= 0.75)
    if (targetBpm / trackBpm <= 0.75) {
      return trackBpm / 2;
    }
    return trackBpm;
  }

  setStretchEngineMode(mode) {
    this.stretchEngineMode = mode;
    this.log(`Stretching Engine mode set to: ${mode.toUpperCase()}`, "system");
    this.updatePlaybackRate();
  }

  setVolume(val) {
    if (this.masterGain && this.audioCtx) {
      const volume = Math.max(0, Math.min(1, val));
      this.masterGain.gain.setTargetAtTime(volume, this.audioCtx.currentTime, 0.01);
    }
  }

  updatePitchShifterForDeck(deckName, rate) {
    const shifter = deckName === 'A' ? this.pitchShifterA : this.pitchShifterB;
    if (shifter) {
      const pitchOffset = 2 * ((1 / rate) - 1);
      shifter.setPitchOffset(pitchOffset);
    }
  }

  updatePitchShifters(rate) {
    this.updatePitchShifterForDeck('A', rate);
    this.updatePitchShifterForDeck('B', rate);
  }

  applyEqualPowerFade(gainParam, startVal, endVal, startTime, duration) {
    const steps = 100;
    const curve = new Float32Array(steps);
    
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      if (startVal > endVal) {
        // Fade out
        curve[i] = startVal * Math.cos(t * Math.PI / 2);
      } else {
        // Fade in
        curve[i] = endVal * Math.sin(t * Math.PI / 2);
      }
    }
    
    gainParam.cancelScheduledValues(startTime);
    gainParam.setValueCurveAtTime(curve, startTime, duration);
  }

  updatePlaybackRate() {
    if (!this.currentTrack) return;
    
    // Calculate speed factor using harmonic effective BPM to support double-time / half-time mixes
    const effectiveBpm = this.getEffectiveBpm(this.currentTrack.id, this.currentTrack.bpm, this.heartRate, this.currentSection);
    let rate = this.heartRate / effectiveBpm;
    rate = Math.max(0.80, Math.min(1.55, rate));
    
    this.playbackRate = rate;
    
    if (this.isSynthFallbackActive) {
      if (this.isPlaying) {
        this.startSynthLoop();
      }
    } else {
      if (!this.isTransitioning) {
        const useDSP = this.stretchEngineMode === 'dsp' && Math.abs(rate - 1.0) >= 0.01;
        this.connectDeckNodes('A', useDSP);
        this.connectDeckNodes('B', useDSP);
        
        const preservesPitch = this.stretchEngineMode === 'native';
        this.deckA.preservesPitch = preservesPitch;
        this.deckA.webkitPreservesPitch = preservesPitch;
        this.deckA.mozPreservesPitch = preservesPitch;
        this.deckB.preservesPitch = preservesPitch;
        this.deckB.webkitPreservesPitch = preservesPitch;
        this.deckB.mozPreservesPitch = preservesPitch;
      }
      
      this.deckA.playbackRate = rate;
      this.deckB.playbackRate = rate;
      
      const activeShifter = this.activeDeck === 'A' ? this.pitchShifterA : this.pitchShifterB;
      const dspActive = this.activeDeck === 'A' ? this.dspActiveA : this.dspActiveB;
      if (activeShifter && dspActive) {
        this.updatePitchShifters(rate);
      }
    }
    
    this.onStateChange();
  }

  getCurrentSectionInfo(time) {
    const sections = this.getNormalizedSections(this.currentTrack);
    if (sections.length === 0) return { name: 'intro', type: 'intro', start: 0, end: 0, energy: 0.5, label: 'Intro' };
    
    const match = sections.find(s => time >= s.start && time < s.end);
    if (match) return match;
    
    if (time < sections[0].start) {
      return { 
        name: sections[0].name, 
        type: sections[0].type, 
        start: 0, 
        end: sections[0].start, 
        energy: sections[0].energy, 
        label: sections[0].label 
      };
    }
    
    const last = sections[sections.length - 1];
    const duration = (this.audioElement && this.audioElement.duration) || last.end;
    return { 
      name: last.name, 
      type: last.type, 
      start: last.start, 
      end: duration, 
      energy: last.energy, 
      label: last.label 
    };
  }

  getTargetEnergy(bpm) {
    if (bpm >= 145) return 0.95;  // Sprint Peak
    if (bpm >= 110) return 0.75;  // Steady Cardio
    return 0.45;                  // Warmup / Cooldown
  }

  getNextSectionEnergy(time) {
    const sections = this.getNormalizedSections(this.currentTrack);
    if (sections.length === 0) return 0.5;
    
    const currentInfo = this.getCurrentSectionInfo(time);
    const currentIdx = sections.findIndex(s => s.name === currentInfo.name);
    
    if (currentIdx !== -1 && currentIdx + 1 < sections.length) {
      return sections[currentIdx + 1].energy || 0.5;
    }
    return 0.0;
  }

  checkDynamicEnergyMismatch() {
    if (!this.currentTrack || this.isTransitioning || this.isSynthFallbackActive) return;
    
    // Settling Buffer Guard: Wait 30 seconds after any song load or internal section jump
    const activeDeck = this.getActiveDeck();
    const playhead = activeDeck.currentTime;
    const elapsedSinceSongStart = this.trackPlayStartTime !== undefined ? Math.abs(playhead - this.trackPlayStartTime) : playhead;
    if (elapsedSinceSongStart < 30.0) {
      return; // Skip pacing checks to let the transition finish settling
    }
    
    // Check if transition is blocked by cooldown period
    const now = Date.now() / 1000;
    const elapsedSinceTransition = now - this.lastTransitionTime;
    if (elapsedSinceTransition < this.minPlayTimeBetweenTransitions) {
      return; // Under cooldown, skip dynamic auto-switches
    }
    
    const time = this.getActiveDeck().currentTime;
    const secInfo = this.getCurrentSectionInfo(time);
    const currentEnergy = secInfo.energy || this.currentTrack.energy || 0.5;
    const targetEnergy = this.getTargetEnergy(this.heartRate);
    
    // If current active section energy is a major mismatch for our target runner energy, skip early
    if (Math.abs(currentEnergy - targetEnergy) > 0.30) {
      this.log(`AI DJ Pacing: Active section '${secInfo.name}' energy (${currentEnergy}) mismatches target energy (${targetEnergy.toFixed(2)}) for ${this.heartRate} BPM. Initiating early transition to a matching track...`, "ai");
      this.nextTrack();
    }
  }

  checkTempoMismatch() {
    if (!this.currentTrack || this.isTransitioning || this.isSynthFallbackActive) return;
    
    // Settling Buffer Guard: Wait 30 seconds after any song load or internal section jump
    const activeDeck = this.getActiveDeck();
    const playhead = activeDeck.currentTime;
    const elapsedSinceSongStart = this.trackPlayStartTime !== undefined ? Math.abs(playhead - this.trackPlayStartTime) : playhead;
    if (elapsedSinceSongStart < 30.0) {
      return; // Skip pacing checks to let the transition finish settling
    }
    
    // Check transition cooldown
    const now = Date.now() / 1000;
    const elapsedSinceTransition = now - this.lastTransitionTime;
    if (elapsedSinceTransition < this.minPlayTimeBetweenTransitions) {
      return;
    }
    
    const effectiveBpm = this.getEffectiveBpm(this.currentTrack.id, this.currentTrack.bpm, this.heartRate, this.currentSection);
    const requiredRate = this.heartRate / effectiveBpm;
    
    // If the required rate is outside our 0.80 - 1.30 clamp range, check if a better track exists
    if (requiredRate < 0.80 || requiredRate > 1.30) {
      const tracksPool = window.TRACKS || [];
      const currentMismatch = Math.abs(this.heartRate - effectiveBpm);
      
      const currentId = this.currentTrack.id;
      const prevId = this.previousTrackId;
      const targetSection = this.heartRate >= 125 ? 'drop' : (this.heartRate >= 110 ? 'verse' : 'intro');
      const betterMatchExists = tracksPool.some(t => {
        if (t.id === currentId || t.id === prevId) return false;
        const tEffective = this.getEffectiveBpm(t.id, t.bpm, this.heartRate, targetSection);
        const tMismatch = Math.abs(this.heartRate - tEffective);
        return tMismatch < currentMismatch;
      });
      
      if (betterMatchExists) {
        this.log(`AI DJ Pacing: Tempo mismatch detected (${requiredRate.toFixed(2)}x is outside 0.80x-1.30x bounds) on '${this.currentTrack.title}'. A better matched track exists. Transitioning to maintain runner pacing...`, "ai");
        this.nextTrack();
      }
    }
  }
  checkSectionCues() {
    if (!this.currentTrack || this.isTransitioning || this.isSynthFallbackActive) return;
    
    // Strict Guard: Enforce 30s minimum playback before checking ANY automatic transition cues
    const activeDeck = this.getActiveDeck();
    if (!activeDeck) return;
    const playhead = activeDeck.currentTime;
    const elapsed = this.trackPlayStartTime !== undefined ? Math.abs(playhead - this.trackPlayStartTime) : playhead;
    if (elapsed < 30.0) {
      return;
    }
    
    // Predictive Loading: If we are 15s away from a potential transition, pre-buffer the next best track
    const isApproachingThreshold = elapsed >= this.targetSliceDuration - 20;
    
    if (isApproachingThreshold && !this.isPreloading) {
      this.preloadNextTrack();
    }
    
    // Apply same cooldown guard used by energy/tempo mismatch checks to prevent rapid-fire
    // intra-song transitions since timeupdate fires up to 20x per second.
    const nowSec = Date.now() / 1000;
    const cooldownOk = (nowSec - this.lastTransitionTime) >= this.minPlayTimeBetweenTransitions;
    
    // Check if we should jump to a better matching section within the current track
    if (cooldownOk) {
      this.checkIntraSongPacing(this.heartRate);
    }
    if (this.isTransitioning) return;
    
    const activeTime = this.getActiveDeck().currentTime;
    const duration = this.getActiveDeck().duration;
    const activeElapsed = activeTime - this.trackPlayStartTime;
    const crossfadeTime = this.heartRate >= 145 ? 6.0 : 12.0; // Matches dynamic transition durations
    
    // Guard: Force the track to play for a minimum duration to prevent rapid 8s track-hopping
    const minPlayTime = Math.min(30, this.targetSliceDuration * 0.6);
    const isApproachingFileEnd = duration && (activeTime >= duration - 4.0);
    
    if (activeElapsed < minPlayTime && !isApproachingFileEnd) {
      return; // Under minimum play time cooldown, skip evaluation
    }
    
    // Determine current section end time
    const secInfo = this.getCurrentSectionInfo(activeTime);
    const sectionEnd = secInfo.end;
    
    // Anticipatory Mixing: Transition if we have played long enough AND we are approaching the end of a section
    // OR if the song is about to end naturally, OR if the maximum track duration has been exceeded.
    const isSliceTimeMet = activeElapsed >= this.targetSliceDuration - crossfadeTime;
    const isApproachingSectionEnd = sectionEnd && (activeTime >= sectionEnd - crossfadeTime);
    const isMaxTimeMet = activeElapsed >= this.maxTrackPlayDuration - crossfadeTime;
    
    // Analyze if the next section is a mismatch for the runner's heart rate
    const targetEnergy = this.getTargetEnergy(this.heartRate);
    const nextEnergy = this.getNextSectionEnergy(activeTime);
    let isNextSectionMismatch = false;
    
    if (nextEnergy > 0.0) {
      if (this.heartRate >= 145 && nextEnergy < 0.8) {
        isNextSectionMismatch = true;
      } else if (this.heartRate >= 110 && this.heartRate < 145 && (nextEnergy < 0.6 || nextEnergy > 0.9)) {
        isNextSectionMismatch = true;
      } else if (this.heartRate < 110 && nextEnergy > 0.8) {
        isNextSectionMismatch = true;
      }
    } else {
      isNextSectionMismatch = true; // End of file is always a mismatch
    }
    
    const shouldTransition = (isSliceTimeMet && isApproachingSectionEnd) || 
                             (isApproachingSectionEnd && isNextSectionMismatch) || 
                             isMaxTimeMet ||
                             isApproachingFileEnd;
    
    if (shouldTransition) {
      const reason = isApproachingFileEnd ? "file ending" : 
                     (isMaxTimeMet ? "max playback duration reached" : 
                     (isNextSectionMismatch ? "next section energy mismatch" : "slice time met"));
      this.log(`AI DJ Transition triggered (${Math.round(activeElapsed)}s played, section '${secInfo.name}' ending or max duration reached, reason: ${reason}). Initiating smooth ${crossfadeTime}s crossfade mix...`, "ai");
      this.nextTrack();
      return;
    }
    
    // Update active section state based on playhead position
    if (secInfo.type !== this.currentSection) {
      this.currentSection = secInfo.type;
      const secLabel = secInfo.label || secInfo.name;
      this.log("Song transitioned naturally into section: " + secLabel, "info");
      this.onStateChange();
    }
  }

  // --- TRANSITIONS & EFFECT SYNTHESIS ---

  // Build-up and Jump to the energetic DROP
  triggerDropTransition() {
    if (this.isTransitioning || !this.currentTrack) return;
    this.isTransitioning = true;
    
    this.log("Executing transition: Raising tension filter...", "transition");
    
    const now = this.audioCtx.currentTime;
    
    // 1. Trigger Watch Haptic Vibrations
    if (window.dispatchEvent) {
      window.dispatchEvent(new CustomEvent('ai-dj-vibrate', { detail: { duration: 1500 } }));
    }
    
    if (this.isSynthFallbackActive) {
      // Synthesizer build-up
      this.synthesizeRiser(1.5, () => {
        this.currentSection = 'drop';
        this.synthStep = 0; // Reset beat step
        this.synthesizeBassDropImpact();
        this.isTransitioning = false;
        this.log("Beat dropped! Running at peak tempo.", "system");
        this.onStateChange();
      });
    } else {
      const activeDeck = this.getActiveDeck();
      const activeFilter = this.getActiveFilter();
      
      // Web Audio Filter sweep: low-pass down to filter out bass, creating build-up tension
      activeFilter.frequency.cancelScheduledValues(now);
      activeFilter.type = 'highpass';
      activeFilter.frequency.setValueAtTime(100, now);
      activeFilter.frequency.exponentialRampToValueAtTime(1500, now + 1.2);
      
      // Synthesize white noise riser
      this.synthesizeRiser(1.5, () => {
        // Jump playhead directly to drop start
        const dropStartTime = this.getSectionStartFromTrack(this.currentTrack, 'drop');
        this.seekDeckToTime(activeDeck, dropStartTime);
        this.currentSection = 'drop';
        this.trackPlayStartTime = dropStartTime; // reset slice reference
        
        // Add to played chunks history to prevent repeats
        this.playedChunksHistory.push({ trackId: this.currentTrack.id, startTime: dropStartTime });
        if (this.playedChunksHistory.length > 25) this.playedChunksHistory.shift();
        
        // Reset filter
        const dropNow = this.audioCtx.currentTime;
        activeFilter.frequency.cancelScheduledValues(dropNow);
        activeFilter.type = 'lowpass';
        activeFilter.frequency.setValueAtTime(20000, dropNow);
        
        // Bass impact boom
        this.synthesizeBassDropImpact();
        
        this.isTransitioning = false;
        this.log("Transition complete. Jumped to Drop moment successfully!", "transition");
        this.onStateChange();
      });
    }
  }

  // Chill Filter and Jump to COOLDOWN outro
  triggerCooldownTransition() {
    if (this.isTransitioning || !this.currentTrack) return;
    this.isTransitioning = true;
    
    this.log("Executing transition: Initiating lowpass sweep for recovery...", "transition");
    
    const now = this.audioCtx.currentTime;
    
    if (this.isSynthFallbackActive) {
      // Synth transition
      this.currentSection = 'cooldown';
      this.isTransitioning = false;
      this.log("Cooldown beats engaged. Relaxed flow.", "system");
      this.onStateChange();
    } else {
      const activeDeck = this.getActiveDeck();
      const activeFilter = this.getActiveFilter();
      
      // Smooth filter sweep: drop cutoff frequency to make the song sound "underwater"
      activeFilter.frequency.cancelScheduledValues(now);
      activeFilter.type = 'lowpass';
      activeFilter.frequency.setValueAtTime(20000, now);
      activeFilter.frequency.exponentialRampToValueAtTime(400, now + 1.5);
      
      setTimeout(() => {
        const cooldownStart = this.getSectionStartFromTrack(this.currentTrack, 'cooldown');
        this.seekDeckToTime(activeDeck, cooldownStart);
        this.currentSection = 'cooldown';
        this.trackPlayStartTime = cooldownStart; // reset slice reference
        
        // Add to played chunks history to prevent repeats
        this.playedChunksHistory.push({ trackId: this.currentTrack.id, startTime: cooldownStart });
        if (this.playedChunksHistory.length > 25) this.playedChunksHistory.shift();
        
        // Slowly release filter
        const coolNow = this.audioCtx.currentTime;
        activeFilter.frequency.cancelScheduledValues(coolNow);
        activeFilter.frequency.exponentialRampToValueAtTime(3000, coolNow + 2.0);
        
        this.isTransitioning = false;
        this.log("Transition complete. Entered Cooldown section.", "transition");
        this.onStateChange();
      }, 1500);
    }
  }

  // Procedural white noise build-up synth riser
  synthesizeRiser(duration, callback) {
    if (!this.audioCtx) this.init();
    if (!this.audioCtx) return;
    
    const now = this.audioCtx.currentTime;
    
    // Create oscillator and white noise buffer
    const bufferSize = this.audioCtx.sampleRate * duration;
    const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1; // White noise
    }
    
    const noiseNode = this.audioCtx.createBufferSource(); // createBufferSource takes no arguments
    noiseNode.buffer = buffer;
    
    // Noise bandpass filter (to sweep frequencies)
    const noiseFilter = this.audioCtx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(200, now);
    noiseFilter.frequency.exponentialRampToValueAtTime(5000, now + duration);
    noiseFilter.Q.setValueAtTime(3, now);
    
    // Volume envelope
    const noiseGain = this.audioCtx.createGain();
    noiseGain.gain.setValueAtTime(0, now);
    noiseGain.gain.linearRampToValueAtTime(0.2, now + duration);
    
    // Synthesize helper pitch sweep (sine wave)
    const osc = this.audioCtx.createOscillator();
    const oscGain = this.audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(800, now + duration);
    
    oscGain.gain.setValueAtTime(0, now);
    oscGain.gain.linearRampToValueAtTime(0.08, now + duration);
    
    // Lowpass on saw oscillator to keep it smooth
    const oscFilter = this.audioCtx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.setValueAtTime(300, now);
    oscFilter.frequency.exponentialRampToValueAtTime(1000, now + duration);
    
    // Connections
    noiseNode.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.audioCtx.destination);
    
    osc.connect(oscFilter);
    oscFilter.connect(oscGain);
    oscGain.connect(this.audioCtx.destination);
    
    // Start & Stop
    noiseNode.start(now);
    noiseNode.stop(now + duration);
    
    osc.start(now);
    osc.stop(now + duration);
    
    setTimeout(callback, duration * 1000);
  }

  // Synthesize a sub-bass kick impact at the drop point
  synthesizeBassDropImpact() {
    if (!this.audioCtx) return;
    
    const now = this.audioCtx.currentTime;
    
    // Sub oscillator
    const subOsc = this.audioCtx.createOscillator();
    const subGain = this.audioCtx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(100, now);
    subOsc.frequency.exponentialRampToValueAtTime(25, now + 0.8);
    
    subGain.gain.setValueAtTime(0.6, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    
    subOsc.connect(subGain);
    subGain.connect(this.audioCtx.destination);
    
    subOsc.start(now);
    subOsc.stop(now + 0.8);
    
    // Crash high frequency impact
    const crashOsc = this.audioCtx.createOscillator();
    const crashGain = this.audioCtx.createGain();
    crashOsc.type = 'triangle';
    crashOsc.frequency.setValueAtTime(2000, now);
    crashGain.gain.setValueAtTime(0.12, now);
    crashGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    
    crashOsc.connect(crashGain);
    crashGain.connect(this.audioCtx.destination);
    crashOsc.start(now);
    crashOsc.stop(now + 0.4);
  }

  // --- PROCEDURAL SYNTHESIZER FALLBACK ---

  activateSynthFallback() {
    this.isSynthFallbackActive = true;
    this.log("AI Procedural Drum Synth activated. Playback is now synthesis-driven.", "system");
    this.onStateChange();
  }

  startSynthLoop() {
    this.stopSynthFallback();
    
    // Calculate interval between beats based on BPM and playbackRate multiplier
    // BPM = Beats Per Minute. E.g., 120 BPM = 2 beats per second. 
    // Step resolution: 16th notes (4 steps per beat)
    const bpm = this.currentTrack ? this.currentTrack.bpm * this.playbackRate : this.heartRate;
    const stepDurationMs = (60 / bpm / 4) * 1000;
    
    this.synthIntervalId = setInterval(() => {
      this.playSynthStep();
    }, stepDurationMs);
  }

  stopSynthFallback() {
    if (this.synthIntervalId) {
      clearInterval(this.synthIntervalId);
      this.synthIntervalId = null;
    }
  }

  playSynthStep() {
    if (!this.audioCtx || this.audioCtx.state === 'suspended') return;
    
    const now = this.audioCtx.currentTime;
    const step = this.synthStep % 16;
    
    // 16-step sequencer:
    // Kick: 0, 4, 8, 12 (Four-on-the-floor)
    // Hi-hat: 2, 6, 10, 14 (Off-beats) or running 16ths in drop
    // Snare: 4, 12 (Backbeat)
    // Synth Arpeggio: dynamic melody running on 16ths
    
    const isDrop = this.currentSection === 'drop';
    const isIntro = this.currentSection === 'intro';
    const isCooldown = this.currentSection === 'cooldown';
    
    // Play kick
    if (step === 0 || step === 4 || step === 8 || step === 12) {
      if (!isCooldown || step === 0 || step === 8) { // Slower kicks in cooldown
        this.triggerSynthKick(now);
      }
    }
    
    // Play hi-hat
    if (step === 2 || step === 6 || step === 10 || step === 14) {
      this.triggerSynthHat(now, 0.05);
    } else if (isDrop && step % 2 === 1) { // Faster hats in drop
      this.triggerSynthHat(now, 0.02);
    }
    
    // Play snare
    if (step === 4 || step === 12) {
      if (isDrop || (!isIntro && !isCooldown)) {
        this.triggerSynthSnare(now);
      }
    }
    
    // Play melody arpeggio
    if (!isIntro) {
      this.triggerSynthMelody(step, now, isDrop, isCooldown);
    }
    
    this.synthStep++;
  }

  triggerSynthKick(time) {
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(0.01, time + 0.15);
    
    gain.gain.setValueAtTime(0.7, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    
    osc.start(time);
    osc.stop(time + 0.15);
  }

  triggerSynthHat(time, vol = 0.05) {
    // Generate white noise for hi-hat
    const bufferSize = this.audioCtx.sampleRate * 0.04;
    const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    
    const noise = this.audioCtx.createBufferSource();
    noise.buffer = buffer;
    
    const filter = this.audioCtx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(8000, time);
    
    const gain = this.audioCtx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.03);
    
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.audioCtx.destination);
    
    noise.start(time);
    noise.stop(time + 0.04);
  }

  triggerSynthSnare(time) {
    // Noise portion
    const bufferSize = this.audioCtx.sampleRate * 0.15;
    const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.audioCtx.createBufferSource();
    noise.buffer = buffer;
    
    const noiseFilter = this.audioCtx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(1000, time);
    
    const noiseGain = this.audioCtx.createGain();
    noiseGain.gain.setValueAtTime(0.2, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.audioCtx.destination);
    
    // Tone portion (triangle wave)
    const osc = this.audioCtx.createOscillator();
    const oscGain = this.audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, time);
    
    oscGain.gain.setValueAtTime(0.15, time);
    oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    
    osc.connect(oscGain);
    oscGain.connect(this.audioCtx.destination);
    
    noise.start(time);
    noise.stop(time + 0.15);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  triggerSynthMelody(step, time, isDrop, isCooldown) {
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    const filter = this.audioCtx.createBiquadFilter();
    
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.audioCtx.destination);
    
    // Arpeggio notes (F minor pentatonic scale: F, Ab, Bb, C, Eb)
    const notes = [87.31, 103.83, 116.54, 130.81, 155.56, 174.61, 207.65, 233.08];
    
    let noteIdx = step % 8;
    if (isDrop) {
      // More aggressive melodic jumps in drop
      noteIdx = (step * 3) % notes.length;
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1200, time);
      filter.frequency.exponentialRampToValueAtTime(200, time + 0.1);
      gain.gain.setValueAtTime(0.08, time);
    } else if (isCooldown) {
      // Soft ambient tone in cooldown
      noteIdx = step % 4; // limit notes
      osc.type = 'sine';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(500, time);
      gain.gain.setValueAtTime(0.12, time);
    } else {
      // Standard running arpeggio
      osc.type = 'triangle';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(800, time);
      gain.gain.setValueAtTime(0.08, time);
    }
    
    osc.frequency.setValueAtTime(notes[noteIdx], time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    
    osc.start(time);
    osc.stop(time + 0.12);
  }

  async lazyAnalyzeTrack(track) {
    if (track.isAnalyzed || track.isAnalyzing || track.url.startsWith('blob:')) return;
    
    // Check IndexedDB persistence cache first
    let cached = null;
    try {
      cached = await this.db.get(track.id);
    } catch (dbErr) {
      this.log(`IndexedDB read failed: ${dbErr.message}`, "warn");
    }
    
    if (cached) {
      try {
        track.bpm      = cached.bpm;
        track.sections = cached.sections;
        track.key      = cached.key || null;
        
        // Restore chunk embeddings (Float32Arrays serialized as plain number arrays)
        if (cached.chunks && cached.chunks.length > 0) {
          track.chunks = cached.chunks.map(c => ({
            startTime: c.startTime,
            endTime:   c.endTime,
            vector:    new Float32Array(c.vector)
          }));
          this.log(`[CACHE] Restored ${track.chunks.length} chunk embeddings for '${track.title}'`, "system");
        }
        track.isAnalyzed = true;
        this.log(`[CACHE] Restored full analysis for '${track.title}' from IndexedDB`, "system");
        this.updatePlaybackRate();
        this.onStateChange();
        return;
      } catch (e) {
        try {
          await this.db.delete(track.id);
        } catch (dbErr) {}
      }
    }

    try {
      track.isAnalyzing = true;
      await this.loadAndAnalyzeTrack(track);
      track.isAnalyzed = true;
      
      // Persist to IndexedDB (serialize Float32Arrays → plain arrays for storage)
      if (track.chunks) {
        const chunksForCache = track.chunks.map(c => ({
          startTime: c.startTime,
          endTime:   c.endTime,
          vector:    Array.from(c.vector)
        }));
        try {
          await this.db.set(track.id, {
            bpm:      track.bpm,
            sections: track.sections,
            chunks:   chunksForCache,
            key:      track.key
          });
          this.log(`[CACHE] Saved full analysis for '${track.title}' to IndexedDB`, "system");
        } catch (dbErr) {
          this.log(`IndexedDB write failed: ${dbErr.message}`, "warn");
        }
      }
    } catch (e) {
      this.log(`Lazy analysis failed for '${track.title}': ${e.message}`, "warn");
    } finally {
      track.isAnalyzing = false;
    }
  }

  // Calculate a 0-100 confidence score of the current match
  getMatchConfidence() {
    if (!this.currentTrack) return 0;
    
    const targetBpm = this.heartRate;
    const currentBpm = this.currentTrack.bpm * this.playbackRate;
    const targetEnergy = this.getTargetEnergy(this.heartRate);
    
    const time = this.getActiveDeck().currentTime;
    const secInfo = this.getCurrentSectionInfo(time);
    const currentEnergy = secInfo.energy || 0.5;
    
    // BPM Confidence: 100 if identical, 0 if > 20% diff
    const bpmDiff = Math.abs(targetBpm - currentBpm) / targetBpm;
    const bpmConf = Math.max(0, 100 - (bpmDiff * 500));
    
    // Energy Confidence: 100 if identical, 0 if > 0.5 diff
    const energyDiff = Math.abs(targetEnergy - currentEnergy);
    const energyConf = Math.max(0, 100 - (energyDiff * 200));
    
    return Math.round((bpmConf * 0.6) + (energyConf * 0.4));
  }

  async loadAndAnalyzeTrack(track) {
    this.log(`AI DJ Brain: Fetching and analyzing '${track.title}'...`, "ai");
    try {
      const response = await fetch(track.url);
      if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
      const arrayBuffer = await response.arrayBuffer();
      
      if (!this.audioCtx) {
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      
      const audioBuffer = await this.audioCtx.decodeAudioData(arrayBuffer);
      const analysis    = this.analyzeAudioBuffer(audioBuffer);
      
      track.bpm      = analysis.bpm;
      track.sections = analysis.sections;
      track.chunks   = analysis.chunks;
      
      // Fix: sections is an array — use .find() not .drop.start
      const dropSec  = Array.isArray(analysis.sections)
        ? analysis.sections.find(s => s.type === 'drop')
        : analysis.sections.drop;
      const dropStart = dropSec ? dropSec.start : 'N/A';
      this.log(`[AI Analysis] '${track.title}' · BPM=${analysis.bpm} · drop@${dropStart}s · ${analysis.chunks.length} chunks`, "ai");
      
      if (this.currentTrack && this.currentTrack.id === track.id) {
        this.updatePlaybackRate();
        this.onStateChange();
      }
    } catch (err) {
      this.log(`AI Analysis failed for '${track.title}': ${err.message}. Using default metadata.`, "warn");
    }
  }

  detectKey(channelData, sampleRate) {
    const fftSize = 4096;
    const hopSize = Math.max(1, Math.floor(channelData.length / 100)); // Analyze 100 frames evenly
    const chroma = new Float32Array(12);
    
    for (let offset = 0; offset + fftSize <= channelData.length; offset += hopSize) {
      const real = new Float32Array(fftSize);
      const imag = new Float32Array(fftSize);
      for (let i = 0; i < fftSize; i++) {
        real[i] = channelData[offset + i];
      }
      this._fft(real, imag, fftSize);
      
      for (let bin = 1; bin < fftSize / 2; bin++) {
        const freq = bin * sampleRate / fftSize;
        if (freq < 80 || freq > 2000) continue;
        const midiNote = 12 * Math.log2(freq / 440) + 69;
        const pitchClass = Math.round(midiNote) % 12;
        const mag = Math.sqrt(real[bin] * real[bin] + imag[bin] * imag[bin]);
        chroma[pitchClass] += mag;
      }
    }
    
    const majorProfile = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
    const minorProfile = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    
    const correlation = (x, y) => {
      let meanX = 0, meanY = 0;
      for (let i = 0; i < 12; i++) { meanX += x[i]; meanY += y[i]; }
      meanX /= 12; meanY /= 12;
      
      let num = 0, denX = 0, denY = 0;
      for (let i = 0; i < 12; i++) {
        const diffX = x[i] - meanX;
        const diffY = y[i] - meanY;
        num += diffX * diffY;
        denX += diffX * diffX;
        denY += diffY * diffY;
      }
      if (denX === 0 || denY === 0) return 0;
      return num / Math.sqrt(denX * denY);
    };
    
    let bestScore = -1;
    let bestKey = '1A';
    
    const camelotMaj = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
    const camelotMin = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];
    
    for (let keyIdx = 0; keyIdx < 12; keyIdx++) {
      const shiftedChroma = new Float32Array(12);
      for (let i = 0; i < 12; i++) {
        shiftedChroma[i] = chroma[(i + keyIdx) % 12];
      }
      
      const majScore = correlation(shiftedChroma, majorProfile);
      if (majScore > bestScore) {
        bestScore = majScore;
        bestKey = camelotMaj[keyIdx];
      }
      
      const minScore = correlation(shiftedChroma, minorProfile);
      if (minScore > bestScore) {
        bestScore = minScore;
        bestKey = camelotMin[keyIdx];
      }
    }
    
    return bestKey;
  }

  getStyleForMismatch(fromTrack, toTrack, targetSection) {
    const currentZone = this.heartRate >= 145 ? 'peak' : (this.heartRate >= 110 ? 'cardio' : 'warmup');
    const targetZone = toTrack.zone;
    
    // Zone shift gets dramatic swell
    if (currentZone !== targetZone) {
      return 'dramatic_swell';
    }
    
    // Tempo mismatch
    const bpmDiff = Math.abs((fromTrack ? fromTrack.bpm : 100) - toTrack.bpm);
    if (bpmDiff >= 15) {
      return Math.random() < 0.5 ? 'tempo_slam' : 'filter_sweep';
    }
    
    // Energy mismatch
    const fromEnergy = fromTrack ? fromTrack.energy : 0.5;
    const toEnergy = toTrack.energy;
    if (Math.abs(fromEnergy - toEnergy) >= 0.3) {
      return Math.random() < 0.5 ? 'bass_cut' : 'echo_out';
    }
    
    return 'filter_sweep';
  }

  getExpandedVector(chunk, chunks) {
    if (!chunk || !chunk.vector || !chunks) return new Float32Array(9);
    const idx = chunks.indexOf(chunk);
    const prev = idx > 0 ? chunks[idx - 1] : chunk;
    const v = chunk.vector;
    const pv = prev.vector;
    
    // Create a 9-dimensional expanded vector (7 static + 2 deltas: delta RMS, delta Centroid)
    const expanded = new Float32Array(9);
    for (let i = 0; i < 7; i++) expanded[i] = v[i];
    expanded[7] = v[0] - pv[0]; // Delta RMS
    expanded[8] = v[1] - pv[1]; // Delta Centroid
    return expanded;
  }

  getChunkBeatPhase(chunk, track) {
    if (!chunk || !track) return 0.0;
    const bpm = track.bpm || 100;
    const beatDuration = 60 / bpm;
    const firstPeak = track.firstPeak || 0.0;
    const elapsed = chunk.startTime - firstPeak;
    const beats = elapsed / beatDuration;
    // Modulo 4 beats representing 1 bar / half-bar phase
    return ((beats % 4) + 4) % 4;
  }

  getTrackKey(trackId) {
    const keys = {
      "stan": "8A",             // A Minor
      "lose_yourself": "8A",     // A Minor
      "the_way_i_am": "4A",      // F Minor
      "eight_mile": "8A",        // A Minor
      "business": "10A",         // B Minor
      "white_america": "4A",     // F Minor
      "good_guy": "7A",          // D Minor
      "till_i_collapse": "1A",   // G# Minor
      "venom": "9A",             // E Minor
      "rap_god": "11A",          // F# Minor
      "lucky_you": "2A",         // E# Minor
      "ringer": "3A",            // Bb Minor
      "greatest": "5A",          // C Minor
      "normal": "6A",            // G Minor
      "stepping_stone": "7A",    // D Minor
      "fall": "8A",              // A Minor
      "kamikaze": "12A",         // F# Minor
      "nice_guy": "10A",         // B Minor
      "good_guy_album": "7A",
      "venom_album": "9A",
      "premonition": "1A",
      "unaccommodating": "11A",
      "you_gon_learn": "3A",
      "those_kinda_nights": "5A",
      "in_too_deep": "6A",
      "godzilla_album": "8A",
      "darkness": "9A",
      "leaving_heaven": "2A",
      "yah_yah": "12A",
      "stepdad": "4A",
      "marsh": "10A",
      "never_love_again": "1A",
      "little_engine": "11A",
      "lock_it_up": "3A",
      "farewell": "6A",
      "no_regrets": "7A",
      "i_will": "8A"
    };
    return keys[trackId] || "8A"; // Default to 8A if not found or custom upload
  }

  getHarmonicCompatibility(key1, key2) {
    if (!key1 || !key2) return 0.5;
    
    const num1 = parseInt(key1);
    const letter1 = key1.slice(-1);
    const num2 = parseInt(key2);
    const letter2 = key2.slice(-1);
    
    if (num1 === num2 && letter1 === letter2) return 1.0;
    
    const diff = Math.abs(num1 - num2);
    const wrappedDiff = Math.min(diff, 12 - diff);
    
    if (wrappedDiff === 0 && letter1 !== letter2) return 0.9;
    if (wrappedDiff === 1 && letter1 === letter2) return 0.8;
    if (wrappedDiff === 1 && letter1 !== letter2) return 0.5;
    
    return 0.0;
  }

  analyzeAudioBuffer(buffer) {
    const sampleRate  = buffer.sampleRate;
    const channelData = buffer.getChannelData(0); // Left channel
    
    // 1. Beat detection (BPM & Downbeat offset)
    const { bpm, firstPeak } = this.detectBPM(channelData, sampleRate);
    
    // 2. Structural energy segmentation (Intro, Verse, Drop, Cooldown)
    const sections = this.detectSections(channelData, sampleRate);
    
    // 3. Musical key extraction via chroma pitch-class profiles
    const key = this.detectKey(channelData, sampleRate);
    
    // 4. Chunk embeddings — 7-dim feature vectors per tempo-adaptive window (Stage 1)
    const t0 = performance.now();
    const chunks = this.embedChunks(channelData, sampleRate, bpm, firstPeak);
    const dt = (performance.now() - t0).toFixed(0);
    this.log(`[EMBED] Computed ${chunks.length} dynamic chunks (8-beat grid, 50% overlap) in ${dt}ms`, "ai");
    
    return { bpm, sections, chunks, key };
  }

  detectBPM(channelData, sampleRate) {
    const step = 20; // Downsample for performance
    const peakThreshold = 0.35;
    const peaks = [];
    
    for (let i = 0; i < channelData.length; i += step) {
      const val = Math.abs(channelData[i]);
      if (val > peakThreshold) {
        peaks.push(i / sampleRate);
        i += Math.round(0.25 * sampleRate); // skip 250ms (min interval)
      }
    }
    
    if (peaks.length < 2) return { bpm: 120, firstPeak: 0 };
    
    const intervals = [];
    for (let i = 1; i < peaks.length; i++) {
      const interval = peaks[i] - peaks[i - 1];
      let possibleBpm = 60 / interval;
      while (possibleBpm < 70) possibleBpm *= 2;
      while (possibleBpm > 180) possibleBpm /= 2;
      intervals.push(Math.round(possibleBpm));
    }
    
    const counts = {};
    let maxCount = 0;
    let modeBpm = 120;
    
    for (const val of intervals) {
      counts[val] = (counts[val] || 0) + 1;
      if (counts[val] > maxCount) {
        maxCount = counts[val];
        modeBpm = val;
      }
    }
    
    return { bpm: modeBpm, firstPeak: peaks[0] || 0.0 };
  }

  detectSections(channelData, sampleRate) {
    const duration = channelData.length / sampleRate;
    const windowSizeSec = 4.0;
    const windowSizeSamples = Math.round(windowSizeSec * sampleRate);
    const stepSamples = windowSizeSamples;
    
    const energies = [];
    
    for (let i = 0; i < channelData.length; i += stepSamples) {
      let sum = 0;
      const end = Math.min(i + windowSizeSamples, channelData.length);
      const count = end - i;
      for (let j = i; j < end; j += 10) {
        sum += channelData[j] * channelData[j];
      }
      const rms = Math.sqrt(sum / (count / 10));
      energies.push({ time: i / sampleRate, rms });
    }
    
    if (energies.length === 0) {
      return [
        { name: 'intro_0', type: 'intro', start: 0, end: Math.round(duration * 0.1), label: "Analyzed Intro", energy: 0.35 },
        { name: 'verse_1', type: 'verse', start: Math.round(duration * 0.1), end: Math.round(duration * 0.4), label: "Analyzed Verse", energy: 0.70 },
        { name: 'drop_2', type: 'drop', start: Math.round(duration * 0.4), end: Math.round(duration * 0.8), label: "Analyzed Drop", energy: 0.95 },
        { name: 'cooldown_3', type: 'cooldown', start: Math.round(duration * 0.8), end: Math.round(duration), label: "Analyzed Cooldown", energy: 0.45 }
      ];
    }
    
    const rmsValues = energies.map(e => e.rms);
    const maxRms = Math.max(...rmsValues);
    const minRms = Math.min(...rmsValues);
    const rmsRange = maxRms - minRms || 1.0;
    
    const smoothed = [];
    for (let i = 0; i < energies.length; i++) {
      const prev = energies[i - 1] ? energies[i - 1].rms : energies[i].rms;
      const next = energies[i + 1] ? energies[i + 1].rms : energies[i].rms;
      smoothed.push((prev + energies[i].rms + next) / 3);
    }
    
    const classifications = smoothed.map((rms, idx) => {
      const time = energies[idx].time;
      const normalizedRms = (rms - minRms) / rmsRange;
      
      let label = 'intro';
      let energyVal = 0.4;
      
      if (normalizedRms >= 0.70) {
        label = 'drop';
        energyVal = 0.95;
      } else if (normalizedRms >= 0.30) {
        label = 'verse';
        energyVal = 0.70;
      } else {
        label = (time > duration * 0.7) ? 'cooldown' : 'intro';
        energyVal = (time > duration * 0.7) ? 0.45 : 0.35;
      }
      return { time, label, energy: energyVal };
    });
    
    // Merge adjacent windows of the same label into continuous sequential sections
    const dynamicSections = [];
    let currentLabel = classifications[0].label;
    let currentStart = classifications[0].time;
    let currentEnergy = classifications[0].energy;
    let sectionCounter = 0;
    
    for (let i = 1; i < classifications.length; i++) {
      if (classifications[i].label !== currentLabel) {
        dynamicSections.push({
          name: `${currentLabel}_${sectionCounter++}`,
          type: currentLabel,
          start: Math.round(currentStart),
          end: Math.round(classifications[i].time),
          label: `Analyzed ${currentLabel.charAt(0).toUpperCase() + currentLabel.slice(1)}`,
          energy: currentEnergy
        });
        currentLabel = classifications[i].label;
        currentStart = classifications[i].time;
        currentEnergy = classifications[i].energy;
      }
    }
    
    dynamicSections.push({
      name: `${currentLabel}_${sectionCounter++}`,
      type: currentLabel,
      start: Math.round(currentStart),
      end: Math.round(duration),
      label: `Analyzed ${currentLabel.charAt(0).toUpperCase() + currentLabel.slice(1)}`,
      energy: currentEnergy
    });
    
    return dynamicSections;
  }

  // ═══════════════════════════════════════════════════════════════════
  // STAGE 1 — CHUNK EMBEDDING SYSTEM
  // 7-dim audio feature vectors per 4-second window, computed in-browser
  // using a full radix-2 FFT. All dims min-max normalized per track.
  // ═══════════════════════════════════════════════════════════════════

  embedChunks(channelData, sampleRate, trackBpm = 100, firstPeak = 0.0) {
    // Dynamic chunking: 8 beats worth of musical duration (2 bars in 4/4 time)
    // Clamped between 2.5s and 6.0s to maintain stability in AI context
    const beatsPerChunk = 8;
    let winSec = (60 / trackBpm) * beatsPerChunk;
    winSec = Math.max(2.5, Math.min(6.0, winSec));
    
    const WIN_SAMPLES = Math.round(winSec * sampleRate);
    const FFT_SIZE    = 2048; // must be power-of-2
    const rawChunks   = [];

    // Phase Snapping: align chunk starts exactly to the downbeat peak phase offset
    const startOffset = Math.max(0, Math.round(firstPeak * sampleRate));
    
    // 50% Overlap Stride to double temporal resolution and avoid spectral boundary dropouts
    const stride = Math.round(WIN_SAMPLES / 2);

    for (let offset = startOffset; offset + WIN_SAMPLES <= channelData.length; offset += stride) {
      const slice = channelData.subarray(offset, offset + WIN_SAMPLES);
      rawChunks.push({
        startTime: offset / sampleRate,
        endTime:   (offset + WIN_SAMPLES) / sampleRate,
        raw:       this.computeChunkFeatures(slice, sampleRate, FFT_SIZE)
      });
    }
    if (rawChunks.length === 0) return [];

    // Min-max normalize each of 7 dimensions across all chunks of this track
    const DIMS = 7;
    const mins = new Float32Array(DIMS).fill(Infinity);
    const maxs = new Float32Array(DIMS).fill(-Infinity);
    for (const c of rawChunks) {
      for (let d = 0; d < DIMS; d++) {
        if (c.raw[d] < mins[d]) mins[d] = c.raw[d];
        if (c.raw[d] > maxs[d]) maxs[d] = c.raw[d];
      }
    }
    return rawChunks.map(c => {
      const vector = new Float32Array(DIMS);
      for (let d = 0; d < DIMS; d++) {
        const range = maxs[d] - mins[d];
        vector[d] = range > 1e-9 ? (c.raw[d] - mins[d]) / range : 0.5;
      }
      return { startTime: c.startTime, endTime: c.endTime, vector };
    });
  }

  computeChunkFeatures(slice, sampleRate, fftSize = 2048) {
    const STRIDE = 8; // time-domain downsample stride

    // ── Feature 0: RMS energy ──────────────────────────────────────────
    let sumSq = 0;
    for (let i = 0; i < slice.length; i += STRIDE) sumSq += slice[i] * slice[i];
    const rms = Math.sqrt(sumSq / Math.ceil(slice.length / STRIDE));

    // ── FFT: build Hann-windowed input from center of slice ────────────
    const real = new Float32Array(fftSize);
    const imag = new Float32Array(fftSize);
    const fftStart = Math.max(0, Math.floor(slice.length / 2) - (fftSize >> 1));
    for (let i = 0; i < fftSize; i++) {
      const src  = fftStart + i;
      const samp = src < slice.length ? slice[src] : 0;
      const hann = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * i) / (fftSize - 1)));
      real[i]    = samp * hann;
    }
    this._fft(real, imag, fftSize);

    const halfSize   = fftSize >> 1;
    const freqPerBin = sampleRate / fftSize;
    const mag        = new Float32Array(halfSize);
    for (let i = 0; i < halfSize; i++)
      mag[i] = Math.sqrt(real[i] * real[i] + imag[i] * imag[i]);

    // ── Feature 1: Spectral Centroid (Hz) ─────────────────────────────
    let totalMag = 0, wFreq = 0;
    for (let i = 1; i < halfSize; i++) { totalMag += mag[i]; wFreq += i * freqPerBin * mag[i]; }
    const centroid = totalMag > 0 ? wFreq / totalMag : 0;

    // ── Feature 2: Zero-Crossing Rate ─────────────────────────────────
    let zcr = 0;
    for (let i = STRIDE; i < slice.length; i += STRIDE)
      if ((slice[i] >= 0) !== (slice[i - STRIDE] >= 0)) zcr++;
    zcr /= Math.ceil(slice.length / STRIDE);

    // ── Features 3-5: Band energies (Low / Mid / High) ─────────────────
    const lowCut = Math.round(250  / freqPerBin);
    const midCut = Math.round(2000 / freqPerBin);
    let lowP = 0, midP = 0, hiP = 0;
    for (let i = 1; i < halfSize; i++) {
      const p = mag[i] * mag[i];
      if      (i <= lowCut) lowP += p;
      else if (i <= midCut) midP += p;
      else                  hiP  += p;
    }
    const lowEnergy  = Math.sqrt(lowP / Math.max(1, lowCut));
    const midEnergy  = Math.sqrt(midP / Math.max(1, midCut - lowCut));
    const highEnergy = Math.sqrt(hiP  / Math.max(1, halfSize - midCut));

    // ── Feature 6: Temporal Flux (onset density) ───────────────────────
    const SUB = 8;
    const subSz = Math.floor(slice.length / SUB);
    const subRms = [];
    for (let s = 0; s < SUB; s++) {
      let ss = 0;
      for (let i = s * subSz; i < (s + 1) * subSz; i += STRIDE) ss += slice[i] * slice[i];
      subRms.push(Math.sqrt(ss / Math.ceil(subSz / STRIDE)));
    }
    let flux = 0;
    for (let i = 1; i < subRms.length; i++) flux += Math.abs(subRms[i] - subRms[i - 1]);
    flux /= (SUB - 1);

    return [rms, centroid, zcr, lowEnergy, midEnergy, highEnergy, flux];
  }

  // In-place radix-2 Cooley-Tukey FFT (n must be a power of 2)
  _fft(real, imag, n) {
    let j = 0;
    for (let i = 1; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = real[i]; real[i] = real[j]; real[j] = t;
            t = imag[i]; imag[i] = imag[j]; imag[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2.0 * Math.PI / len;
      const wRe = Math.cos(ang), wIm = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let uRe = 1.0, uIm = 0.0;
        const half = len >> 1;
        for (let k = 0; k < half; k++) {
          const eRe = real[i + k], eIm = imag[i + k];
          const oRe = real[i+k+half]*uRe - imag[i+k+half]*uIm;
          const oIm = real[i+k+half]*uIm + imag[i+k+half]*uRe;
          real[i+k]      = eRe + oRe;  imag[i+k]      = eIm + oIm;
          real[i+k+half] = eRe - oRe;  imag[i+k+half] = eIm - oIm;
          const nu = uRe*wRe - uIm*wIm;  uIm = uRe*wIm + uIm*wRe;  uRe = nu;
        }
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // STAGE 2 — GEMINI AI BRAIN
  // Sends top-5 cosine candidates + workout context to Gemini.
  // Returns { jumpTime, transitionStyle, reason, confidence } or null.
  // ═══════════════════════════════════════════════════════════════════

  async askGeminiForBestChunk(targetTrack, currentTime) {
    if (!this.geminiApiKey) return null;
    if (!this.currentTrack || !this.currentTrack.chunks || !targetTrack.chunks) return null;

    // Find current chunk vector
    const srcChunks = this.currentTrack.chunks;
    const curChunk  = srcChunks.find(c => currentTime >= c.startTime && currentTime < c.endTime)
                      || srcChunks[srcChunks.length - 1];
    if (!curChunk) return null;

    // Pre-filter: phase-align chunks and select top 5 using expanded vector cosine matching
    const srcPhase = this.getChunkBeatPhase(curChunk, this.currentTrack);
    const rawCandidates = targetTrack.chunks.map((c, idx) => ({ c, idx }));
    
    let phaseAligned = rawCandidates.filter(item => {
      const isPlayed = this.playedChunksHistory.some(h => h.trackId === targetTrack.id && h.startTime === item.c.startTime);
      if (isPlayed) return false;
      const targetPhase = this.getChunkBeatPhase(item.c, targetTrack);
      const phaseDiff = Math.abs(srcPhase - targetPhase);
      const wrappedPhaseDiff = Math.min(phaseDiff, 4 - phaseDiff);
      return wrappedPhaseDiff <= 0.15;
    });

    if (phaseAligned.length === 0) {
      phaseAligned = rawCandidates.filter(item => {
        return !this.playedChunksHistory.some(h => h.trackId === targetTrack.id && h.startTime === item.c.startTime);
      });
    }

    const curExpanded = this.getExpandedVector(curChunk, srcChunks);
    const scored = phaseAligned.map(item => {
      const cExpanded = this.getExpandedVector(item.c, targetTrack.chunks);
      return {
        idx: item.idx,
        chunk: item.c,
        score: this.cosineSimilarity(curExpanded, cExpanded)
      };
    }).sort((a, b) => b.score - a.score).slice(0, 5);

    const zone      = this.heartRate >= 145 ? 'PEAK' : (this.heartRate >= 110 ? 'CARDIO' : 'WARMUP');
    const curSec    = this.getSectionTypeAtTime(this.currentTrack, currentTime);
    const dimLabels = ['rms','centroid','zcr','lowBand','midBand','highBand','flux'];

    const candidateJSON = scored.map((s, i) => ({
      index:     i,
      startTime: +s.chunk.startTime.toFixed(1),
      section:   this.getSectionTypeAtTime(targetTrack, s.chunk.startTime),
      cosineSim: +s.score.toFixed(3),
      vector:    Array.from(s.chunk.vector).map(v => +v.toFixed(3))
    }));

    // Workout stats formatting
    const elapsedMins = Math.floor(this.workoutStats.elapsedSeconds / 60);
    const elapsedSecs = this.workoutStats.elapsedSeconds % 60;
    const statsText = `Elapsed Time: ${elapsedMins}:${String(elapsedSecs).padStart(2, '0')} | Distance: ${this.workoutStats.distanceKm.toFixed(2)} km`;
    
    // History log formatting
    const historyLogEntries = this.transitionHistoryLog.slice(-3).map((l, i) => {
      return `${i + 1}. Style: ${l.style} | Outgoing: ${l.fromTrackId || 'None'} -> Incoming: ${l.toTrackId} | HR Delta 30s post: ${l.hrDelta >= 0 ? '+' : ''}${l.hrDelta} BPM`;
    }).join('\n');
    const historyText = historyLogEntries.length > 0 ? historyLogEntries : "None (First transition of workout session).";
    
    // House Style priming
    const preferredStyles = Object.entries(this.tasteProfile.styles)
      .filter(([_, rating]) => rating > 0)
      .map(([style]) => style);
    const houseStyleText = preferredStyles.length > 0
      ? `Runner's biometric response indicates positive momentum for these styles: ${preferredStyles.join(', ')}`
      : "Mix transition styles dynamically to maintain variety.";

    // Style Repetition constraint
    const preventRepetitionText = this.lastTransitionStyle 
      ? `CRITICAL: Do NOT select "${this.lastTransitionStyle}" as the transitionStyle (choose from others), since it was used in the previous transition.`
      : "";

    const prompt = `You are an AI DJ engine making a live crossfade decision for a runner.

WORKOUT TELEMETRY:
- Heart rate: ${this.heartRate} BPM  |  Zone: ${zone}
- Workout Stats: ${statsText}

DJ HISTORY & TASTE PROFILE:
- Last 3 Transitions:
${historyText}
- House Style Guide: ${houseStyleText}
${preventRepetitionText}

CURRENT SONIC METRICS:
- Now playing: "${this.currentTrack.title}" at t=${currentTime.toFixed(1)}s  (section: ${curSec})
- Current chunk embedding [${dimLabels.join(', ')}]:
  ${Array.from(curChunk.vector).map(v => v.toFixed(3)).join(', ')}

TARGET TRACK: "${targetTrack.title}" (${targetTrack.bpm} BPM)
TOP-5 CANDIDATE CHUNKS (pre-filtered by phase-alignment and cosine similarity):
${JSON.stringify(candidateJSON, null, 2)}

Pick the single best chunk to crossfade into, considering:
• Sonic continuity (embedding similarity)
• Runner's heart rate zone and energy arc
• Musical momentum and section energy
• Which transition style fits the sonic character based on these constraints:
  - filter_sweep / tempo_slam: use for tempo mismatches, routine mid-song switches
  - bass_cut / echo_out: use for energy mismatches, drop-to-drop switches
  - tape_stop / pitch_riser: reserve for songs naturally ending or manual skips
  - dramatic_swell: use for heart rate zone shifts (e.g. Cardio -> Peak)

Reply ONLY with valid JSON — no markdown, no prose:
{"chunkIndex":<0-4>,"confidence":<0.0-1.0>,"transitionStyle":"<style>","reason":"<one concise sentence>"}`.trim();

    try {
      const res = await fetch(
        `/api/dj-brain`,
        {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ prompt }),
          signal: AbortSignal.timeout(800) // 800ms race timeout
        }
      );
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const json    = await res.json();
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!rawText) throw new Error('Empty Gemini response');

      // Strip any accidental markdown fences
      const clean   = rawText.replace(/^```[\w]*\n?/,'').replace(/\n?```$/,'');
      const parsed  = JSON.parse(clean);

      const pickedEntry = scored[parsed.chunkIndex];
      if (!pickedEntry) throw new Error(`Invalid chunkIndex ${parsed.chunkIndex}`);

      const validStyles = ['filter_sweep','tempo_slam','echo_out','bass_cut','tape_stop','pitch_riser','dramatic_swell'];
      const finalStyle  = validStyles.includes(parsed.transitionStyle)
        ? parsed.transitionStyle : null;

      return {
        jumpTime:        pickedEntry.chunk.startTime,
        transitionStyle: finalStyle,
        reason:          parsed.reason || '',
        confidence:      parsed.confidence || 0
      };
    } catch (err) {
      this.log(`[GEMINI] API call failed (${err.message}) — falling back to cosine similarity`, "warn");
      return null;
    }
  }

  findBestChunkByCosine(targetTrack, currentTime) {
    if (!this.currentTrack?.chunks?.length || !targetTrack?.chunks?.length) return null;
    const srcChunks = this.currentTrack.chunks;
    const curChunk  = srcChunks.find(c => currentTime >= c.startTime && currentTime < c.endTime)
                      || srcChunks[srcChunks.length - 1];
    if (!curChunk) return null;

    const curExpanded = this.getExpandedVector(curChunk, srcChunks);
    const srcPhase = this.getChunkBeatPhase(curChunk, this.currentTrack);
    const targetEnergy = this.getTargetEnergy(this.heartRate);
    
    // Beat-Phase alignment filter
    let candidates = targetTrack.chunks.filter(c => {
      const isPlayed = this.playedChunksHistory.some(h => h.trackId === targetTrack.id && h.startTime === c.startTime);
      if (isPlayed) return false;
      const targetPhase = this.getChunkBeatPhase(c, targetTrack);
      const phaseDiff = Math.abs(srcPhase - targetPhase);
      const wrappedPhaseDiff = Math.min(phaseDiff, 4 - phaseDiff);
      return wrappedPhaseDiff <= 0.15;
    });

    if (candidates.length === 0) {
      candidates = targetTrack.chunks.filter(c => {
        return !this.playedChunksHistory.some(h => h.trackId === targetTrack.id && h.startTime === c.startTime);
      });
    }
    
    let best = null, bestScore = -Infinity;
    for (const c of candidates) {
      const cExpanded = this.getExpandedVector(c, targetTrack.chunks);
      const sim   = this.cosineSimilarity(curExpanded, cExpanded);
      const bias  = 0.08 * (1.0 - Math.abs(c.vector[0] - targetEnergy)); // RMS dim
      const score = sim + bias;
      if (score > bestScore) { bestScore = score; best = { startTime: c.startTime, similarity: sim }; }
    }
    return best;
  }

  cosineSimilarity(a, b) {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { dot += a[i]*b[i]; na += a[i]*a[i]; nb += b[i]*b[i]; }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    return denom < 1e-9 ? 0 : dot / denom;
  }

  getSectionTypeAtTime(track, time) {
    const sections = this.getNormalizedSections(track);
    const match    = sections.find(s => time >= s.start && time < s.end);
    return match ? match.type : 'intro';
  }

  forceTransitionWithStyle(style) {
    if (this.isTransitioning) {
      this.log("Transition already in progress. Ignoring force transition request.", "warn");
      return;
    }
    this.log(`Manual transition request: Forcing '${style.toUpperCase()}' transition...`, "info");
    
    let targetZone = 'warmup';
    if (this.heartRate >= 145) {
      targetZone = 'peak';
    } else if (this.heartRate >= 110) {
      targetZone = 'cardio';
    }
    
    const tracksPool = window.TRACKS || [];
    if (tracksPool.length === 0) return;
    
    const currentId = this.currentTrack ? this.currentTrack.id : null;
    const prevId = this.previousTrackId;
    let available = tracksPool.filter(t => t.id !== currentId && t.id !== prevId && !this.playedHistory.includes(t.id));
    if (available.length === 0) {
      available = tracksPool.filter(t => t.id !== currentId);
    }
    if (available.length === 0) available = tracksPool;
    
    const targetBpm = this.heartRate;
    const targetEnergy = targetBpm >= 145 ? 0.95 : (targetBpm >= 110 ? 0.75 : 0.45);
    const playSection = targetBpm >= 125 ? 'drop' : (targetBpm >= 110 ? 'verse' : 'intro');
    
    const getMatchScore = (t) => {
      const normalizedSecs = this.getNormalizedSections(t);
      const matchedSec = normalizedSecs.find(s => s.type === playSection);
      const sectionEnergy = matchedSec ? matchedSec.energy : (t.energy || 0.5);
      const bpmDiff = Math.abs(t.bpm - targetBpm);
      const energyDiff = Math.abs(sectionEnergy - targetEnergy);
      return (bpmDiff * 0.6) + (energyDiff * 100 * 0.4);
    };
    
    available.sort((a, b) => getMatchScore(a) - getMatchScore(b));
    const nextTrack = available[0] || tracksPool[0];
    
    this.autoSwitchToTrack(nextTrack, targetZone, true, style);
  }
}

// Export for usage in module scope or window
if (typeof module !== 'undefined' && module.exports) {
  module.exports = AIDJEngine;
} else {
  window.AIDJEngine = AIDJEngine;
}

// ─────────────────────────────────────────────────────────────────────
// CHRIS WILSON'S JUNGLE PITCH SHIFTER
// ─────────────────────────────────────────────────────────────────────

function createFadeBuffer(context, activeTime, fadeTime) {
    var length1 = Math.round(activeTime * context.sampleRate);
    var length2 = Math.round((activeTime - 2*fadeTime) * context.sampleRate);
    var length = length1 + length2;
    var buffer = context.createBuffer(1, length, context.sampleRate);
    var p = buffer.getChannelData(0);
        
    var fadeLength = Math.round(fadeTime * context.sampleRate);
    var fadeIndex1 = fadeLength;
    var fadeIndex2 = length1 - fadeLength;
    
    for (var i = 0; i < length1; ++i) {
        var value;
        if (i < fadeIndex1) {
            value = Math.sqrt(i / fadeLength);
        } else if (i >= fadeIndex2) {
            value = Math.sqrt(1 - (i - fadeIndex2) / fadeLength);
        } else {
            value = 1;
        }
        p[i] = value;
    }
    for (var i = length1; i < length; ++i) {
        p[i] = 0;
    }
    return buffer;
}

function createDelayTimeBuffer(context, activeTime, fadeTime, shiftUp) {
    var length1 = Math.round(activeTime * context.sampleRate);
    var length2 = Math.round((activeTime - 2*fadeTime) * context.sampleRate);
    var length = length1 + length2;
    var buffer = context.createBuffer(1, length, context.sampleRate);
    var p = buffer.getChannelData(0);
    
    for (var i = 0; i < length1; ++i) {
        if (shiftUp) {
            p[i] = (length1 - i) / length;
        } else {
            p[i] = i / length1;
        }
    }
    for (var i = length1; i < length; ++i) {
        p[i] = 0;
    }
    return buffer;
}

class Jungle {
  constructor(context) {
    this.context = context;
    this.input = context.createGain();
    this.output = context.createGain();
    
    var delayTime = 0.050;
    var fadeTime = 0.025;
    var bufferTime = 0.050;
    
    var mod1 = context.createBufferSource();
    var mod2 = context.createBufferSource();
    var mod3 = context.createBufferSource();
    var mod4 = context.createBufferSource();
    
    this.shiftDownBuffer = createDelayTimeBuffer(context, bufferTime, fadeTime, false);
    this.shiftUpBuffer = createDelayTimeBuffer(context, bufferTime, fadeTime, true);
    
    mod1.buffer = this.shiftDownBuffer;
    mod2.buffer = this.shiftDownBuffer;
    mod3.buffer = this.shiftUpBuffer;
    mod4.buffer = this.shiftUpBuffer;
    
    mod1.loop = true;
    mod2.loop = true;
    mod3.loop = true;
    mod4.loop = true;

    var mod1Gain = context.createGain();
    var mod2Gain = context.createGain();
    var mod3Gain = context.createGain();
    mod3Gain.gain.value = 0;
    var mod4Gain = context.createGain();
    mod4Gain.gain.value = 0;

    mod1.connect(mod1Gain);
    mod2.connect(mod2Gain);
    mod3.connect(mod3Gain);
    mod4.connect(mod4Gain);

    var modGain1 = context.createGain();
    var modGain2 = context.createGain();

    var delay1 = context.createDelay();
    var delay2 = context.createDelay();
    
    mod1Gain.connect(modGain1);
    mod2Gain.connect(modGain2);
    mod3Gain.connect(modGain1);
    mod4Gain.connect(modGain2);
    
    modGain1.connect(delay1.delayTime);
    modGain2.connect(delay2.delayTime);

    var fade1 = context.createBufferSource();
    var fade2 = context.createBufferSource();
    var fadeBuffer = createFadeBuffer(context, bufferTime, fadeTime);
    
    fade1.buffer = fadeBuffer;
    fade2.buffer = fadeBuffer;
    fade1.loop = true;
    fade2.loop = true;

    var mix1 = context.createGain();
    var mix2 = context.createGain();
    mix1.gain.value = 0;
    mix2.gain.value = 0;

    fade1.connect(mix1.gain);    
    fade2.connect(mix2.gain);
        
    this.input.connect(delay1);
    this.input.connect(delay2);    
    delay1.connect(mix1);
    delay2.connect(mix2);
    mix1.connect(this.output);
    mix2.connect(this.output);
    
    var t = context.currentTime + 0.050;
    var t2 = t + bufferTime - fadeTime;
    mod1.start(t);
    mod2.start(t2);
    mod3.start(t);
    mod4.start(t2);
    fade1.start(t);
    fade2.start(t2);

    this.mod1 = mod1;
    this.mod2 = mod2;
    this.mod1Gain = mod1Gain;
    this.mod2Gain = mod2Gain;
    this.mod3Gain = mod3Gain;
    this.mod4Gain = mod4Gain;
    this.modGain1 = modGain1;
    this.modGain2 = modGain2;
    this.fade1 = fade1;
    this.fade2 = fade2;
    this.mix1 = mix1;
    this.mix2 = mix2;
    this.delay1 = delay1;
    this.delay2 = delay2;
    this.defaultDelayTime = delayTime;
    
    this.setDelay(delayTime);
  }
  
  setDelay(delayTime) {
    const now = this.context.currentTime;
    this.modGain1.gain.setTargetAtTime(0.5 * delayTime, now, 0.010);
    this.modGain2.gain.setTargetAtTime(0.5 * delayTime, now, 0.010);
  }
  
  setPitchOffset(mult) {
    if (mult > 0) { // pitch up
      this.mod1Gain.gain.value = 0;
      this.mod2Gain.gain.value = 0;
      this.mod3Gain.gain.value = 1;
      this.mod4Gain.gain.value = 1;
    } else { // pitch down
      this.mod1Gain.gain.value = 1;
      this.mod2Gain.gain.value = 1;
      this.mod3Gain.gain.value = 0;
      this.mod4Gain.gain.value = 0;
    }
    this.setDelay(this.defaultDelayTime * Math.abs(mult));
  }
}

// ─────────────────────────────────────────────────────────────────────
// INDEXEDDB FEATURE EMBEDDINGS CACHE DATABASE
// ─────────────────────────────────────────────────────────────────────

class DJDatabase {
  constructor() {
    this.dbName = 'AIDJFeatureCache';
    this.dbVersion = 1;
    this.storeName = 'features';
    this.db = null;
  }
  
  init() {
    return new Promise((resolve, reject) => {
      if (this.db) return resolve(this.db);
      const request = indexedDB.open(this.dbName, this.dbVersion);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'trackId' });
        }
      };
      request.onsuccess = (e) => {
        this.db = e.target.result;
        resolve(this.db);
      };
      request.onerror = (e) => reject(e.target.error);
    });
  }
  
  get(trackId) {
    return this.init().then(db => {
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(this.storeName, 'readonly');
        const store = transaction.objectStore(this.storeName);
        const request = store.get(trackId);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    });
  }
  
  set(trackId, data) {
    return this.init().then(db => {
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(this.storeName, 'readwrite');
        const store = transaction.objectStore(this.storeName);
        const request = store.put({ trackId, ...data });
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    });
  }

  delete(trackId) {
    return this.init().then(db => {
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(this.storeName, 'readwrite');
        const store = transaction.objectStore(this.storeName);
        const request = store.delete(trackId);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    });
  }
}
