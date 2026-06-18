class AIDJEngine {
  constructor(onLogCallback, onStateChangeCallback) {
    this.onLog = onLogCallback || console.log;
    this.onStateChange = onStateChangeCallback || (() => {});
    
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
    this.filterA = null;
    this.filterB = null;
    this.gainA = null;
    this.gainB = null;
    this.analyserNode = null;
    
    // Engine State
    this.isPlaying = false;
    this.currentTrack = null;
    this.previousTrackId = null;
    this.currentZone = 'cardio';
    this.heartRate = 120;
    this.playbackRate = 1.0;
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
    
    // Fallback Procedural Beat Synthesizer
    this.isSynthFallbackActive = false;
    this.synthIntervalId = null;
    this.synthStep = 0;
    
    // Recently played history to prevent repetitive loops
    this.playedHistory = [];
    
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
      
      // Create graph nodes
      this.sourceA = this.audioCtx.createMediaElementSource(this.deckA);
      this.sourceB = this.audioCtx.createMediaElementSource(this.deckB);
      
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
      
      // Connections: Deck -> Filter -> Gain -> Analyser -> Output
      this.sourceA.connect(this.filterA);
      this.filterA.connect(this.gainA);
      this.gainA.connect(this.analyserNode);
      
      this.sourceB.connect(this.filterB);
      this.filterB.connect(this.gainB);
      this.gainB.connect(this.analyserNode);
      
      this.analyserNode.connect(this.audioCtx.destination);
      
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
    
    // Reset play start time for elapsed duration calculations
    this.trackPlayStartTime = 0;
    // Note: trackSessionCount is incremented in autoSwitchToTrack for transitions
    // Only increment here when setTrack is called directly (initial load / upload)
    if (!this.isTransitioning) {
      this.trackSessionCount[track.id] = (this.trackSessionCount[track.id] || 0) + 1;
    }
    
    this.currentSection = 'intro';
    
    // Lazy trigger dynamic AI analysis of this track
    this.lazyAnalyzeTrack(track);
    
    this.updatePlaybackRate();
    this.onStateChange();
  }

  handleAudioError(e) {
    this.log(`Network audio fetch failed or blocked (CORS). Activating AI Procedural Synth Fallback.`, "warn");
    this.activateSynthFallback();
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

  setHeartRate(bpm) {
    this.heartRate = bpm;
    
    // Determine the target zone for the new heart rate
    let targetZone = 'warmup';
    if (bpm >= 145) {
      targetZone = 'peak';
    } else if (bpm >= 110) {
      targetZone = 'cardio';
    }
    
    // Auto-swap ONLY triggers when heart rate actively CROSSES a zone boundary
    if (this.isPlaying && targetZone !== this.currentZone && !this.isTransitioning) {
      this.log(`Heart rate zone boundary crossed! Transitioning: '${this.currentZone.toUpperCase()}' -> '${targetZone.toUpperCase()}' (${bpm} BPM).`, "ai");
      this.currentZone = targetZone; // Update zone immediately to prevent multiple triggers
      this.autoSwitchToZone(targetZone, bpm);
      return;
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

  autoSwitchToZone(targetZone, bpm) {
    const tracksPool = window.TRACKS || [];
    
    // 1. Get all tracks in the target zone
    const zoneTracks = tracksPool.filter(t => t.zone === targetZone);
    if (zoneTracks.length === 0) {
      this.log(`No track in library found matching zone '${targetZone}'.`, "warn");
      this.updatePlaybackRate();
      return;
    }
    
    // 2. Filter out current track and immediate previous track (strict No-Prev-Song clause)
    const currentId = this.currentTrack ? this.currentTrack.id : null;
    const prevId = this.previousTrackId;
    let candidates = zoneTracks.filter(t => t.id !== currentId && t.id !== prevId);
    
    // 3. Try to find candidates that have NOT been played recently (not in playedHistory)
    let freshCandidates = candidates.filter(t => !this.playedHistory.includes(t.id));
    
    // Custom Compatibility Match Score: combines BPM speed matching (60%) and section energy level matching (40%)
    const targetEnergy = targetZone === 'peak' ? 0.95 : (targetZone === 'cardio' ? 0.75 : 0.45);
    const playSection = bpm >= 125 ? 'drop' : (bpm >= 110 ? 'verse' : 'intro');
    
    const getMatchScore = (t) => {
      // Data Science Heuristic: Weighted multi-dimensional match
      const sectionEnergy = (t.sections && t.sections[playSection] && t.sections[playSection].energy) || t.energy || 0.5;
      
      // 1. BPM Proximity (Weight: 50%) - How much do we have to stretch the song?
      const bpmDiff = Math.abs(t.bpm - bpm);
      const bpmScore = Math.min(100, (bpmDiff / 20) * 100); // 0 error at 0 diff, 100 error at 20 bpm diff
      
      // 2. Energy Alignment (Weight: 40%) - Does the mood match the heart rate?
      const energyDiff = Math.abs(sectionEnergy - targetEnergy);
      const energyScore = energyDiff * 100;
      
      // 3. Variety Bonus (Weight: 10%) - Slightly penalize tracks that were played recently
      const historyIndex = this.playedHistory.indexOf(t.id);
      const varietyPenalty = historyIndex !== -1 ? (historyIndex / this.playedHistory.length) * 20 : 0;
      
      return (bpmScore * 0.5) + (energyScore * 0.4) + varietyPenalty;
    };
    
    let targetTrack = null;
    if (freshCandidates.length > 0) {
      // Sort fresh candidates by their weighted AI match score (lower is better)
      freshCandidates.sort((a, b) => getMatchScore(a) - getMatchScore(b));
      targetTrack = freshCandidates[0];
    } else if (candidates.length > 0) {
      // All candidates are in history. Pick the match that is played least recently (lowest index)
      candidates.sort((a, b) => {
        const idxA = this.playedHistory.indexOf(a.id);
        const idxB = this.playedHistory.indexOf(b.id);
        return idxA - idxB;
      });
      targetTrack = candidates[0];
    } else {
      // Extreme fallback: relax strict previous track exclusion, but still exclude current track
      let fallbackCandidates = zoneTracks.filter(t => t.id !== currentId);
      if (fallbackCandidates.length > 0) {
        fallbackCandidates.sort((a, b) => getMatchScore(a) - getMatchScore(b));
        targetTrack = fallbackCandidates[0];
      } else if (zoneTracks.length > 0) {
        // Only 1 track in zone and it IS the current one — take it (repeat)
        targetTrack = zoneTracks[0];
      }
      // If zoneTracks is empty, targetTrack remains null and the caller logs a warning
    }
    
    if (targetTrack) {
      this.autoSwitchToTrack(targetTrack, targetZone, false); // False = smooth automatic crossfade (5s)
    } else {
      this.log(`No suitable track found for zone '${targetZone}'.`, "warn");
      this.updatePlaybackRate();
    }
  }

  autoSwitchToTrack(targetTrack, targetZone, isManual = false) {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    
    this.init(); // Ensure audioCtx is initialized
    
    const crossfadeTime = isManual ? 4.0 : 8.0; // Slower, extended crossfade (4s for manual, 8s for auto)
    
    // Choose a different DJ transition style each time to keep the mix dynamic
    const styles = ['filter_sweep', 'tempo_slam', 'echo_out', 'bass_cut'];
    const availableStyles = styles.filter(s => s !== this.lastTransitionStyle);
    const style = availableStyles[Math.floor(Math.random() * availableStyles.length)];
    this.lastTransitionStyle = style;
    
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
      
      // Load target track on the inactive deck
      inactiveDeck.src = targetTrack.url;
      inactiveDeck.load();
      
      const onMetadataLoaded = () => {
        inactiveDeck.removeEventListener('loadedmetadata', onMetadataLoaded);
        
        // Logical section starting point based on heart rate intensity & play count rotation
        let startSec = 'intro';
        let jumpTime = 0;
        
        // Register play count to rotate sections (Play different parts before repeating drops)
        // Increment here (the single source of truth for auto-transitions); setTrack skips this during transitions.
        this.trackSessionCount[targetTrack.id] = (this.trackSessionCount[targetTrack.id] || 0) + 1;
        const playCount = this.trackSessionCount[targetTrack.id];
        const rotation = playCount % 3;
        
        const getSectionStart = (type) => this.getSectionStartFromTrack(targetTrack, type);
        
        if (this.heartRate >= 125) { // Sprint Peak or High Cardio
          if (rotation === 1) {
            startSec = 'drop';
            jumpTime = getSectionStart('drop');
          } else if (rotation === 2) {
            startSec = 'verse';
            jumpTime = getSectionStart('verse');
          } else {
            startSec = 'intro';
            jumpTime = getSectionStart('intro');
          }
        } else if (this.heartRate >= 110) { // Steady Cardio
          if (rotation === 1) {
            startSec = 'verse';
            jumpTime = getSectionStart('verse');
          } else if (rotation === 2) {
            startSec = 'drop';
            jumpTime = getSectionStart('drop');
          } else {
            startSec = 'intro';
            jumpTime = getSectionStart('intro');
          }
        } else { // Warmup / Recovery
          if (rotation === 1) {
            startSec = 'intro';
            jumpTime = getSectionStart('intro');
          } else if (rotation === 2) {
            startSec = 'verse';
            jumpTime = getSectionStart('verse');
          } else {
            startSec = 'cooldown';
            jumpTime = getSectionStart('cooldown');
          }
        }
        
        inactiveDeck.currentTime = jumpTime;
        this.trackPlayStartTime = jumpTime; // Reset slice start reference
        
        // Match playbackRate immediately on load
        let rate = this.heartRate / targetTrack.bpm;
        rate = Math.max(0.90, Math.min(1.15, rate)); // Clamped tightly to 0.90 - 1.15 to prevent chipmunk speed
        inactiveDeck.playbackRate = rate;
        
        // Silence inactive deck before play
        inactiveGain.gain.setValueAtTime(0.001, this.audioCtx.currentTime);
        
        // Open inactive filter initially unless styling overrides
        inactiveFilter.type = 'lowpass';
        inactiveFilter.frequency.setValueAtTime(20000, this.audioCtx.currentTime);
        
        inactiveDeck.play().then(() => {
          this.log(`AI DJ: Deck ${this.activeDeck === 'A' ? 'B' : 'A'} started playing at ${startSec.toUpperCase()}. executing crossfade style: [${style.toUpperCase()}]`, "transition");
          
          const fadeNow = this.audioCtx.currentTime;
          
          // Apply animation styles depending on DJ mix choice
          if (style === 'filter_sweep') {
            // --- STYLE 1: FILTER SWEEP CROSSFADE ---
            // Outgoing deck high-passed to remove bass progressively
            activeFilter.type = 'highpass';
            activeFilter.frequency.cancelScheduledValues(fadeNow);
            activeFilter.frequency.setValueAtTime(80, fadeNow);
            activeFilter.frequency.exponentialRampToValueAtTime(3000, fadeNow + crossfadeTime);
            
            activeGain.gain.cancelScheduledValues(fadeNow);
            activeGain.gain.setValueAtTime(activeGain.gain.value, fadeNow);
            activeGain.gain.exponentialRampToValueAtTime(0.001, fadeNow + crossfadeTime);
            
            // Incoming deck low-passed to introduce melody first, opening up fully by the end
            inactiveFilter.type = 'lowpass';
            inactiveFilter.frequency.cancelScheduledValues(fadeNow);
            inactiveFilter.frequency.setValueAtTime(200, fadeNow);
            inactiveFilter.frequency.exponentialRampToValueAtTime(20000, fadeNow + crossfadeTime);
            
            inactiveGain.gain.cancelScheduledValues(fadeNow);
            inactiveGain.gain.setValueAtTime(0.001, fadeNow);
            inactiveGain.gain.linearRampToValueAtTime(0.8, fadeNow + crossfadeTime);
            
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
                activeDeck.playbackRate = startRate + (targetRate - startRate) * ratio;
              }
            }, 50);
            this.activeTransitionInterval = slamInterval;
            
            activeGain.gain.cancelScheduledValues(fadeNow);
            activeGain.gain.setValueAtTime(activeGain.gain.value, fadeNow);
            activeGain.gain.exponentialRampToValueAtTime(0.001, fadeNow + crossfadeTime);
            
            inactiveGain.gain.cancelScheduledValues(fadeNow);
            inactiveGain.gain.setValueAtTime(0.001, fadeNow);
            inactiveGain.gain.linearRampToValueAtTime(0.8, fadeNow + crossfadeTime);
            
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
            activeGain.gain.exponentialRampToValueAtTime(0.001, fadeNow + crossfadeTime);
            
            // Low-pass filter sweeps down progressively to sound muffled/cavernous on echo tail
            activeFilter.type = 'lowpass';
            activeFilter.frequency.cancelScheduledValues(fadeNow);
            activeFilter.frequency.setValueAtTime(20000, fadeNow);
            activeFilter.frequency.exponentialRampToValueAtTime(200, fadeNow + crossfadeTime);
            
            // Fade in incoming deck
            inactiveGain.gain.cancelScheduledValues(fadeNow);
            inactiveGain.gain.setValueAtTime(0.001, fadeNow);
            inactiveGain.gain.linearRampToValueAtTime(0.8, fadeNow + crossfadeTime);
            
          } else if (style === 'bass_cut') {
            // --- STYLE 4: BASS CUT (DROP SWAP) ---
            // High-pass filter inactive deck so only vocal/melodic highs mix in
            inactiveFilter.type = 'highpass';
            inactiveFilter.frequency.setValueAtTime(800, fadeNow);
            
            activeGain.gain.cancelScheduledValues(fadeNow);
            activeGain.gain.setValueAtTime(activeGain.gain.value, fadeNow);
            activeGain.gain.exponentialRampToValueAtTime(0.001, fadeNow + crossfadeTime);
            
            inactiveGain.gain.cancelScheduledValues(fadeNow);
            inactiveGain.gain.setValueAtTime(0.001, fadeNow);
            inactiveGain.gain.linearRampToValueAtTime(0.8, fadeNow + crossfadeTime);
          }
          
          // White noise riser during crossfade
          if (this.heartRate >= 125) {
            this.synthesizeRiser(crossfadeTime, () => {});
          }
          
          setTimeout(() => {
            // Pause the old deck once fully faded out
            activeDeck.pause();
            
            // Swap active deck reference
            this.updateTrackState(targetTrack);
            this.currentSection = startSec;
            this.activeDeck = this.activeDeck === 'A' ? 'B' : 'A';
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
      const sectionEnergy = (t.sections && t.sections[playSection] && t.sections[playSection].energy) || t.energy || 0.5;
      const bpmDiff = Math.abs(t.bpm - targetBpm);
      const energyDiff = Math.abs(sectionEnergy - targetEnergy);
      return (bpmDiff * 0.5) + (energyDiff * 40);
    };
    
    available.sort((a, b) => getMatchScore(a) - getMatchScore(b));
    const nextTrack = available[0];
    
    if (nextTrack) {
      this.log(`AI DJ Predictive Loading: Pre-buffering '${nextTrack.title}' for upcoming transition.`, "system");
      const inactiveDeck = this.getInactiveDeck();
      inactiveDeck.src = nextTrack.url;
      inactiveDeck.preload = "auto";
      inactiveDeck.load();
    }
  }

  nextTrack() {
    // Guard: if already mid-transition, do nothing (autoSwitchToTrack has its own guard
    // but we skip the expensive filter/sort work and prevent duplicate log spam)
    if (this.isTransitioning) {
      this.log("nextTrack() called but a transition is already in progress. Skipping.", "warn");
      return;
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
    
    // 1. Filter out the current track, the immediate previous track, and recently played tracks
    const currentId = this.currentTrack ? this.currentTrack.id : null;
    const prevId = this.previousTrackId;
    
    let available = tracksPool.filter(t => t.id !== currentId && t.id !== prevId && !this.playedHistory.includes(t.id));
    
    // If all other tracks are in history, relax history but strictly enforce current/prev exclusions
    if (available.length === 0) {
      this.playedHistory = currentId ? [currentId] : [];
      if (prevId) this.playedHistory.push(prevId);
      available = tracksPool.filter(t => t.id !== currentId && t.id !== prevId);
    }
    
    // Extreme fallback: if library is very small, just filter out current track
    if (available.length === 0) {
      available = tracksPool.filter(t => t.id !== currentId);
    }
    
    // 2. Sort available tracks by weighted match score (BPM matching + section energy matching)
    const targetBpm = this.heartRate;
    const targetEnergy = targetBpm >= 145 ? 0.95 : (targetBpm >= 110 ? 0.75 : 0.45);
    const playSection = targetBpm >= 125 ? 'drop' : (targetBpm >= 110 ? 'verse' : 'intro');
    
    const getMatchScore = (t) => {
      const sectionEnergy = (t.sections && t.sections[playSection] && t.sections[playSection].energy) || t.energy || 0.5;
      const bpmDiff = Math.abs(t.bpm - targetBpm);
      const energyDiff = Math.abs(sectionEnergy - targetEnergy);
      return (bpmDiff * 0.6) + (energyDiff * 100 * 0.4);
    };
    
    available.sort((a, b) => getMatchScore(a) - getMatchScore(b));
    
    const nextTrack = available[0] || tracksPool[0];
    
    this.log(`AI DJ Recommendation: Selected next best track: '${nextTrack.title}' (Native: ${nextTrack.bpm} BPM, Target: ${targetBpm} BPM).`, "ai");
    this.autoSwitchToTrack(nextTrack, targetZone, true); // true = snappy manual skip
  }

  prevTrack() {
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
      this.getActiveDeck().currentTime = targetTime;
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
      
      activeGain.gain.cancelScheduledValues(now);
      activeGain.gain.setValueAtTime(activeGain.gain.value, now);
      activeGain.gain.exponentialRampToValueAtTime(0.01, now + 0.8);
      
      setTimeout(() => {
        activeDeck.currentTime = targetTime;
        this.currentSection = match ? match.type : targetSection;
        
        const endNow = this.audioCtx.currentTime;
        activeFilter.frequency.cancelScheduledValues(endNow);
        activeFilter.frequency.setValueAtTime(500, endNow);
        activeFilter.frequency.exponentialRampToValueAtTime(20000, endNow + 0.8);
        
        activeGain.gain.cancelScheduledValues(endNow);
        activeGain.gain.setValueAtTime(0.01, endNow);
        activeGain.gain.linearRampToValueAtTime(0.8, endNow + 0.8);
        
        this.isTransitioning = false;
        this.log(`Internal jump complete. Synced to '${targetSection}' section.`, "system");
        this.onStateChange();
      }, 900);
    }
  }

  updatePlaybackRate() {
    if (!this.currentTrack) return;
    
    // Calculate speed factor to match heart rate
    // Clamp playback rate between 0.90x and 1.15x to keep it musical and avoid chipmunk vocals
    let rate = this.heartRate / this.currentTrack.bpm;
    rate = Math.max(0.90, Math.min(1.15, rate));
    
    this.playbackRate = rate;
    
    if (this.isSynthFallbackActive) {
      if (this.isPlaying) {
        this.startSynthLoop();
      }
    } else {
      // Set playback rate on both decks so they match tempo seamlessly
      this.deckA.playbackRate = rate;
      this.deckB.playbackRate = rate;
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
    
    // Check transition cooldown
    const now = Date.now() / 1000;
    const elapsedSinceTransition = now - this.lastTransitionTime;
    if (elapsedSinceTransition < this.minPlayTimeBetweenTransitions) {
      return;
    }
    
    const requiredRate = this.heartRate / this.currentTrack.bpm;
    
    // If the required rate is outside our 0.90 - 1.15 clamp range, check if a better track exists
    if (requiredRate < 0.90 || requiredRate > 1.15) {
      const tracksPool = window.TRACKS || [];
      const currentMismatch = Math.abs(this.heartRate - this.currentTrack.bpm);
      
      const currentId = this.currentTrack.id;
      const prevId = this.previousTrackId;
      const betterMatchExists = tracksPool.some(t => {
        if (t.id === currentId || t.id === prevId) return false;
        const tMismatch = Math.abs(this.heartRate - t.bpm);
        return tMismatch < currentMismatch;
      });
      
      if (betterMatchExists) {
        this.log(`AI DJ Pacing: Tempo mismatch detected (${requiredRate.toFixed(2)}x is outside 0.90x-1.15x bounds) on '${this.currentTrack.title}'. A better matched track exists. Transitioning to maintain runner pacing...`, "ai");
        this.nextTrack();
      }
    }
  }

  checkSectionCues() {
    if (!this.currentTrack || this.isTransitioning || this.isSynthFallbackActive) return;
    
    // Predictive Loading: If we are 15s away from a potential transition, pre-buffer the next best track
    const time = this.getActiveDeck().currentTime;
    const elapsed = time - this.trackPlayStartTime;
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
    
    const time = this.getActiveDeck().currentTime;
    const duration = this.getActiveDeck().duration;
    const elapsed = time - this.trackPlayStartTime;
    const crossfadeTime = 8.0; // 8.0s extended crossfade for auto mixes
    
    // Determine current section end time
    const secInfo = this.getCurrentSectionInfo(time);
    const sectionEnd = secInfo.end;
    
    // Anticipatory Mixing: Transition if we have played long enough AND we are approaching the end of a section
    // OR if the song is about to end naturally, OR if the maximum track duration has been exceeded.
    const isSliceTimeMet = elapsed >= this.targetSliceDuration - crossfadeTime;
    const isApproachingSectionEnd = sectionEnd && (time >= sectionEnd - crossfadeTime);
    const isApproachingFileEnd = duration && (time >= duration - crossfadeTime);
    const isMaxTimeMet = elapsed >= this.maxTrackPlayDuration - crossfadeTime;
    
    // Analyze if the next section is a mismatch for the runner's heart rate
    const targetEnergy = this.getTargetEnergy(this.heartRate);
    const nextEnergy = this.getNextSectionEnergy(time);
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
                             (isApproachingSectionEnd && isNextSectionMismatch && !this.hasUpcomingMatchingSection(time, targetEnergy)) || 
                             isMaxTimeMet ||
                             isApproachingFileEnd;
    
    if (shouldTransition) {
      const reason = isApproachingFileEnd ? "file ending" : 
                     (isMaxTimeMet ? "max playback duration reached" : 
                     (isNextSectionMismatch ? "next section energy mismatch" : "slice time met"));
      this.log(`AI DJ Transition triggered (${Math.round(elapsed)}s played, section '${secInfo.name}' ending or max duration reached, reason: ${reason}). Initiating smooth ${crossfadeTime}s crossfade mix...`, "ai");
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
        activeDeck.currentTime = dropStartTime;
        this.currentSection = 'drop';
        this.trackPlayStartTime = dropStartTime; // reset slice reference
        
        // Reset filter
        const dropNow = this.audioCtx.currentTime;
        activeFilter.cancelScheduledValues(dropNow);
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
        activeDeck.currentTime = cooldownStart;
        this.currentSection = 'cooldown';
        this.trackPlayStartTime = cooldownStart; // reset slice reference
        
        // Slowly release filter
        const coolNow = this.audioCtx.currentTime;
        activeFilter.cancelScheduledValues(coolNow);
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
    if (track.isAnalyzed || track.url.startsWith('blob:')) return;
    
    // Check persistence cache first
    const cached = localStorage.getItem(`ai_dj_analysis_${track.id}`);
    if (cached) {
      try {
        const data = JSON.parse(cached);
        track.bpm = data.bpm;
        track.sections = data.sections;
        track.isAnalyzed = true;
        this.log(`AI DJ Brain: Restored analysis for '${track.title}' from local storage cache.`, "system");
        this.updatePlaybackRate();
        this.onStateChange();
        return;
      } catch (e) {
        localStorage.removeItem(`ai_dj_analysis_${track.id}`);
      }
    }

    try {
      track.isAnalyzed = true;
      await this.loadAndAnalyzeTrack(track);
      
      // Save to persistence cache
      localStorage.setItem(`ai_dj_analysis_${track.id}`, JSON.stringify({
        bpm: track.bpm,
        sections: track.sections
      }));
    } catch (e) {
      // fallback metadata remains active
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
    this.log(`AI DJ Brain: Fetching and dynamically analyzing audio buffer for '${track.title}'...`, "ai");
    try {
      const response = await fetch(track.url);
      if (!response.ok) throw new Error(`Fetch failed: ${response.status}`);
      const arrayBuffer = await response.arrayBuffer();
      
      if (!this.audioCtx) {
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      
      const audioBuffer = await this.audioCtx.decodeAudioData(arrayBuffer);
      const analysis = this.analyzeAudioBuffer(audioBuffer);
      
      track.bpm = analysis.bpm;
      track.sections = analysis.sections;
      
      this.log(`[AI Analysis] Dynamic analysis complete for '${track.title}'. Real BPM: ${analysis.bpm}. Peak Drop found at ${analysis.sections.drop.start}s.`, "ai");
      
      if (this.currentTrack && this.currentTrack.id === track.id) {
        this.updatePlaybackRate();
        this.onStateChange();
      }
    } catch (err) {
      this.log(`AI Analysis failed for '${track.title}': ${err.message}. Using default metadata.`, "warn");
    }
  }

  analyzeAudioBuffer(buffer) {
    const sampleRate = buffer.sampleRate;
    const channelData = buffer.getChannelData(0); // Left channel analysis
    
    // 1. Beat detection (BPM)
    const bpm = this.detectBPM(channelData, sampleRate);
    
    // 2. Structural energy segmentation (Intro, Verse, Drop, Cooldown)
    const sections = this.detectSections(channelData, sampleRate);
    
    return { bpm, sections };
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
    
    if (peaks.length < 2) return 120;
    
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
    
    return modeBpm;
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
}

// Export for usage in module scope or window
if (typeof module !== 'undefined' && module.exports) {
  module.exports = AIDJEngine;
} else {
  window.AIDJEngine = AIDJEngine;
}
