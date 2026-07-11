document.addEventListener('DOMContentLoaded', () => {
  // --- STATE VARIABLES ---
  let activeTrackIndex = Math.floor(Math.random() * TRACKS.length);
  let workoutSeconds = 0;
  let simulatedDistance = 0.0;
  let simulatedCalories = 0;
  let isWorkoutRunning = false;
  let isDraggingTimeline = false;
  let timerIntervalId = null;
  let animationFrameId = null;
  
  // Local reference for visualizer checks (engine still emits state but analyser is needed for drawing)
  const djEngine = new AIDJEngine();
  
  // --- DOM ELEMENTS ---
  const watchCase = document.getElementById('watchCase');
  const watchActionButton = document.getElementById('watchActionButton');
  const watchCrown = document.getElementById('watchCrown');
  
  const viewStart = document.getElementById('viewStart');
  const viewWorkout = document.getElementById('viewWorkout');
  const btnStartWorkout = document.getElementById('btnStartWorkout');
  
  const watchBpmVal = document.getElementById('watchBpmVal');
  const watchHeartIcon = document.getElementById('watchHeartIcon');
  const watchDjStatus = document.getElementById('watchDjStatus');
  const watchStatTime = document.getElementById('watchStatTime');
  const watchStatDist = document.getElementById('watchStatDist');
  const watchStatPace = document.getElementById('watchStatPace');
  const watchStatCal = document.getElementById('watchStatCal');
  const watchTrackTitle = document.getElementById('watchTrackTitle');
  
  const btnWatchPrev = document.getElementById('btnWatchPrev');
  const btnWatchPlayPause = document.getElementById('btnWatchPlayPause');
  const btnWatchNext = document.getElementById('btnWatchNext');
  
  const heartRateSlider = document.getElementById('heartRateSlider');
  const bpmSliderVal = document.getElementById('bpmSliderVal');
  
  const presetWarmup = document.getElementById('presetWarmup');
  const presetSteady = document.getElementById('presetSteady');
  const presetSprint = document.getElementById('presetSprint');
  const presetCooldown = document.getElementById('presetCooldown');
  
  const trackLibrary = document.getElementById('trackLibrary');
  const trackUploadInput = document.getElementById('trackUploadInput');
  const consoleTerminal = document.getElementById('consoleTerminal');
  const visPlaybackRate = document.getElementById('visPlaybackRate');
  const statusIndicator = document.getElementById('statusIndicator');
  const engineNative = document.getElementById('engineNative');
  const engineDSP = document.getElementById('engineDSP');
  const masterVolumeSlider = document.getElementById('masterVolumeSlider');
  const volumeSliderVal = document.getElementById('volumeSliderVal');
  
  const canvasEqualizer = document.getElementById('canvasEqualizer');
  const ctxEq = canvasEqualizer.getContext('2d');
  
  const timelineProgress = document.getElementById('timelineProgress');
  
  // Timeline labels
  const secIntro = document.getElementById('secIntro');
  const secVerse = document.getElementById('secVerse');
  const secDrop = document.getElementById('secDrop');
  const secCooldown = document.getElementById('secCooldown');
  
  // ML Scanner DOM
  const mlScannerOverlay = document.getElementById('mlScannerOverlay');
  const mlScannerProgressBar = document.getElementById('mlScannerProgressBar');
  const mlScannerLog = document.getElementById('mlScannerLog');

  // --- INITIALIZATION ---
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  renderTrackLibrary();
  
  // Set initial engine configurations
  Pipeline.emit(EVENTS.BIOMETRIC_UPDATE, { bpm: 120, source: 'simulator' });
  updateHeartAnimation(120);
  
  // --- CONSOLE LOGGER ---
  function logToConsole(message, type = "info") {
    const line = document.createElement('div');
    line.className = 'console-line';
    const now = new Date();
    const timeStr = now.toTimeString().split(' ')[0] + '.' + String(now.getMilliseconds()).padStart(3, '0');
    line.innerHTML = `<span class="time">${timeStr}</span><span class="tag-${type}">[${type.toUpperCase()}]</span> ${message}`;
    consoleTerminal.appendChild(line);
    consoleTerminal.scrollTop = consoleTerminal.scrollHeight;

    // Send log to server log endpoint
    fetch('/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: `[${type.toUpperCase()}] ${message}`
    }).catch(() => {});
  }

  // Global uncaught exception listener to forward JavaScript errors
  window.addEventListener('error', (e) => {
    logToConsole(`UNCAUGHT EXCEPTION: ${e.message} at ${e.filename}:${e.lineno}:${e.colno}`, 'warn');
  });
  
  // --- PIPELINE SUBSCRIPTIONS ---
  Pipeline.on(EVENTS.ENGINE_LOG, (data) => {
    logToConsole(data.message, data.type);
  });

  Pipeline.on(EVENTS.ENGINE_STATE_CHANGE, (state) => {
    updateWatchUI(state);
  });

  Pipeline.on(EVENTS.ENGINE_TRACK_CHANGE, (data) => {
    const index = TRACKS.findIndex(t => t.id === data.trackId);
    if (index !== -1) {
      activeTrackIndex = index;
      highlightActiveLibraryTrack();
    }
  });

  Pipeline.on(EVENTS.ENGINE_HAPTIC, (data) => {
    const duration = data.duration || 1000;
    logToConsole(`Watch haptic motor active: Pulsing watch chassis for ${duration}ms.`, "system");
    watchCase.classList.add('vibrate');
    setTimeout(() => {
      watchCase.classList.remove('vibrate');
    }, duration);
  });

  // Push initial greeting to log console
  logToConsole("Welcome to HeartBeat DJ Ultimate Pipeline Dashboard.", "system");
  logToConsole("Event Bus initialized. Ready for sensor integration.", "ai");

  // --- EVENT LISTENERS ---
  
  // Start Run Button
  btnStartWorkout.addEventListener('click', startWorkout);
  
  // Watch Play / Pause
  btnWatchPlayPause.addEventListener('click', () => {
    Pipeline.emit(EVENTS.UI_PLAY_PAUSE);
  });
  
  // Watch Next / Prev
  btnWatchNext.addEventListener('click', () => {
    if (isWorkoutRunning) Pipeline.emit(EVENTS.UI_NEXT_TRACK);
  });
  btnWatchPrev.addEventListener('click', () => {
    if (isWorkoutRunning) Pipeline.emit(EVENTS.UI_PREV_TRACK);
  });
  
  // Physical Watch Buttons
  watchActionButton.addEventListener('click', () => {
    logToConsole("Physical Action Button pressed. Force-triggering DJ drop transition!", "system");
    // Force transition
    if (isWorkoutRunning) {
      // Simulate heart rate spike to trigger transition
      heartRateSlider.value = 165;
      triggerHeartRateChange(165);
    }
  });
  
  watchCrown.addEventListener('click', () => {
    logToConsole("Digital Crown pressed. Cycling display metrics.", "system");
    // Visual indicator on watch
    watchCrown.style.transform = 'translateY(-50%) scaleX(0.7)';
    setTimeout(() => watchCrown.style.transform = 'translateY(-50%) scale(1)', 100);
    // Cycle tracks
    if (isWorkoutRunning) {
      Pipeline.emit(EVENTS.UI_NEXT_TRACK);
    }
  });

  // Slider change
  let biometricThrottleTimeout = null;
  heartRateSlider.addEventListener('input', (e) => {
    const bpm = parseInt(e.target.value);
    
    // Update the UI immediately for real-time responsiveness
    bpmSliderVal.innerText = bpm;
    watchBpmVal.innerText = bpm;
    updateHeartAnimation(bpm);
    
    // Throttle the actual biometric update event sent to the engine
    if (!biometricThrottleTimeout) {
      biometricThrottleTimeout = setTimeout(() => {
        const currentBpm = parseInt(heartRateSlider.value);
        Pipeline.emit(EVENTS.BIOMETRIC_UPDATE, { bpm: currentBpm, source: 'simulator' });
        
        // Color code slider based on heart rate zones
        if (currentBpm >= 150) {
          heartRateSlider.className = "custom-slider sprint-active";
          setActivePreset(presetSprint);
        } else if (currentBpm >= 115) {
          heartRateSlider.className = "custom-slider";
          setActivePreset(presetSteady);
        } else if (currentBpm >= 90) {
          heartRateSlider.className = "custom-slider";
          setActivePreset(presetWarmup);
        } else {
          heartRateSlider.className = "custom-slider";
          setActivePreset(presetCooldown);
        }
        
        biometricThrottleTimeout = null;
      }, 100);
    }
  });

  heartRateSlider.addEventListener('change', (e) => {
    const bpm = parseInt(e.target.value);
    triggerHeartRateChange(bpm);
  });
  
  if (masterVolumeSlider) {
    masterVolumeSlider.addEventListener('input', (e) => {
      const volPercent = parseInt(e.target.value);
      if (volumeSliderVal) volumeSliderVal.innerText = volPercent;
      djEngine.setVolume(volPercent / 100);
    });
  }
  
  // Presets listeners
  const presets = [presetWarmup, presetSteady, presetSprint, presetCooldown];
  presets.forEach(preset => {
    preset.addEventListener('click', () => {
      // Update active state
      presets.forEach(p => p.classList.remove('active'));
      preset.classList.add('active');
      
      const bpm = parseInt(preset.getAttribute('data-bpm'));
      heartRateSlider.value = bpm;
      triggerHeartRateChange(bpm);
    });
  });

  // Audio Stretching Engine toggles
  if (engineNative && engineDSP) {
    engineNative.addEventListener('click', () => {
      engineNative.classList.add('active');
      engineDSP.classList.remove('active');
      djEngine.setStretchEngineMode('native');
    });
    engineDSP.addEventListener('click', () => {
      engineDSP.classList.add('active');
      engineNative.classList.remove('active');
      djEngine.setStretchEngineMode('dsp');
    });
  }

  // Audio Upload
  trackUploadInput.addEventListener('change', handleTrackUpload);

  // --- GEMINI AI BRAIN KEY PANEL ---
  const geminiKeyInput   = document.getElementById('geminiKeyInput');
  const geminiSaveBtn    = document.getElementById('geminiSaveBtn');
  const geminiStatusBadge = document.getElementById('geminiStatusBadge');

  function setGeminiStatus(connected) {
    if (connected) {
      geminiStatusBadge.textContent = '● Gemini Connected';
      geminiStatusBadge.className   = 'gemini-status-badge online';
      geminiSaveBtn.textContent     = 'Disconnect';
    } else {
      geminiStatusBadge.textContent = '○ Offline Mode';
      geminiStatusBadge.className   = 'gemini-status-badge offline';
      geminiSaveBtn.textContent     = 'Connect';
    }
  }

  // Restore saved key status on page load from proxy server
  fetch('/api/key-status')
    .then(res => res.json())
    .then(data => {
      if (data.hasKey) {
        geminiKeyInput.value = '••••••••••••••••••••'; // mask key
        djEngine.geminiApiKey = 'PROXY_CONNECTED'; // indicator flag
        setGeminiStatus(true);
        logToConsole('[GEMINI] Proxy server is configured with API key. AI Brain active.', 'ai');
      }
    })
    .catch(err => {
      logToConsole('[GEMINI] Failed to fetch proxy key status: ' + err.message, 'warn');
    });

  geminiSaveBtn.addEventListener('click', async () => {
    const isConnected = geminiSaveBtn.textContent === 'Disconnect';
    if (isConnected) {
      // Disconnect: call API
      try {
        const res = await fetch('/api/disconnect-key', { method: 'POST' });
        if (res.ok) {
          djEngine.geminiApiKey = null;
          geminiKeyInput.value = '';
          setGeminiStatus(false);
          logToConsole('[GEMINI] Proxy API key removed. Falling back to local cosine similarity.', 'warn');
        }
      } catch (err) {
        logToConsole('[GEMINI] Failed to disconnect key: ' + err.message, 'warn');
      }
    } else {
      // Connect new key: post to server proxy
      const key = geminiKeyInput.value.trim();
      if (!key || key.length < 10) {
        logToConsole('[GEMINI] Invalid key length. Key must be at least 10 characters long.', 'warn');
        geminiKeyInput.style.borderColor = '#ff4d6d';
        setTimeout(() => geminiKeyInput.style.borderColor = '', 1500);
        return;
      }
      
      try {
        const res = await fetch('/api/setup-key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key })
        });
        
        if (res.ok) {
          djEngine.geminiApiKey = 'PROXY_CONNECTED';
          geminiKeyInput.value = '••••••••••••••••••••'; // mask key
          setGeminiStatus(true);
          logToConsole('[GEMINI] API key successfully set on proxy server. AI Brain active.', 'ai');
        } else {
          const errData = await res.json();
          logToConsole(`[GEMINI] Failed to configure key: ${errData.message}`, 'warn');
        }
      } catch (err) {
        logToConsole('[GEMINI] Failed to configure key: ' + err.message, 'warn');
      }
    }
  });

  // Allow pressing Enter in the key input to save
  geminiKeyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') geminiSaveBtn.click();
  });

  // --- MANUAL TRANSITION STYLE OVERRIDES ---
  const transitionButtons = document.querySelectorAll('.btn-transition');
  transitionButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      if (!isWorkoutRunning) {
        logToConsole("Start a workout run first to trigger AI DJ transitions!", "warn");
        return;
      }
      const style = btn.getAttribute('data-style');
      djEngine.forceTransitionWithStyle(style);
    });
  });


  
  function startWorkout() {
    Pipeline.emit(EVENTS.UI_START_WORKOUT);
    
    viewStart.classList.remove('active');
    viewWorkout.classList.add('active');
    isWorkoutRunning = true;
    statusIndicator.innerText = "Running";
    statusIndicator.style.color = "var(--accent-green)";
    
    logToConsole("Workout session initiated on watch. GPS connected.", "system");
    
    // Set first track
    Pipeline.emit(EVENTS.UI_SET_TRACK, { track: TRACKS[activeTrackIndex] });
    
    // Start workout metrics increment loop
    workoutSeconds = 0;
    simulatedDistance = 0.0;
    simulatedCalories = 0;
    
    timerIntervalId = setInterval(updateWorkoutMetrics, 1000);
    
    // Play music
    Pipeline.emit(EVENTS.UI_PLAY_PAUSE);
    
    // Start Visualizer Canvas loop
    startVisualizer();
  }
  
  function updateWorkoutMetrics() {
    if (!djEngine.isPlaying) return;
    
    workoutSeconds++;
    djEngine.workoutStats = {
      elapsedSeconds: workoutSeconds,
      distanceKm: simulatedDistance
    };
    
    // Format timer
    const hrs = String(Math.floor(workoutSeconds / 3600)).padStart(2, '0');
    const mins = String(Math.floor((workoutSeconds % 3600) / 60)).padStart(2, '0');
    const secs = String(workoutSeconds % 60).padStart(2, '0');
    watchStatTime.innerText = `${hrs}:${mins}:${secs}`;
    
    // Pace Calculation based on Heart Rate
    const paceSecondsPerKm = Math.round(40000 / djEngine.heartRate);
    
    // Format Pace to min:sec
    const paceMins = Math.floor(paceSecondsPerKm / 60);
    const paceSecs = String(paceSecondsPerKm % 60).padStart(2, '0');
    watchStatPace.innerText = `${paceMins}:${paceSecs} /km`;
    
    // Distance increments
    const distanceInc = 1 / paceSecondsPerKm;
    simulatedDistance += distanceInc;
    watchStatDist.innerText = `${simulatedDistance.toFixed(2)} km`;
    
    // Calories burned rate
    const calorieInc = djEngine.heartRate * 0.0015;
    simulatedCalories += calorieInc;
    watchStatCal.innerText = `${Math.round(simulatedCalories)} kcal`;
    
    // Update track duration timeline progress
    if (!isDraggingTimeline) {
      if (!djEngine.isSynthFallbackActive && djEngine.audioElement.duration) {
        const percent = (djEngine.audioElement.currentTime / djEngine.audioElement.duration) * 100;
        timelineProgress.style.width = `${percent}%`;
      } else if (djEngine.isSynthFallbackActive) {
        const stepPercent = ((djEngine.synthStep % 16) / 16) * 100;
        timelineProgress.style.width = `${stepPercent}%`;
      }
    }
  }

  function triggerHeartRateChange(bpm) {
    bpmSliderVal.innerText = bpm;
    watchBpmVal.innerText = bpm;
    
    // Adjust heart icon pulse speed
    updateHeartAnimation(bpm);
    
    // Send rate to pipeline
    Pipeline.emit(EVENTS.BIOMETRIC_UPDATE, { bpm, source: 'simulator' });
    
    // Color code slider based on heart rate zones
    if (bpm >= 150) {
      heartRateSlider.className = "custom-slider sprint-active";
      setActivePreset(presetSprint);
    } else if (bpm >= 115) {
      heartRateSlider.className = "custom-slider";
      setActivePreset(presetSteady);
    } else if (bpm >= 90) {
      heartRateSlider.className = "custom-slider";
      setActivePreset(presetWarmup);
    } else {
      heartRateSlider.className = "custom-slider";
      setActivePreset(presetCooldown);
    }
  }
  
  function updateHeartAnimation(bpm) {
    const duration = 60 / bpm;
    watchHeartIcon.style.animationDuration = `${duration}s`;
  }
  
  function setActivePreset(activeButton) {
    presets.forEach(p => p.classList.remove('active'));
    activeButton.classList.add('active');
  }

  // --- RENDER LIBRARY & HIGHLIGHTS ---

  function renderTrackLibrary() {
    trackLibrary.innerHTML = "";
    TRACKS.forEach((track, index) => {
      const item = document.createElement('div');
      item.className = `track-item ${index === activeTrackIndex ? 'active' : ''}`;
      item.setAttribute('data-id', track.id);
      
      item.innerHTML = `
        <div class="track-info">
          <span class="track-title">${track.title}</span>
          <span class="track-desc">${track.artist} &bull; ${track.genre}</span>
        </div>
        <span class="track-bpm">${track.bpm} BPM</span>
      `;
      
      item.addEventListener('click', () => {
        activeTrackIndex = index;
        highlightActiveLibraryTrack();
        logToConsole(`Library track selected: ${track.title}`, "info");
        
        Pipeline.emit(EVENTS.UI_SET_TRACK, { track });
        if (isWorkoutRunning) {
          if (!djEngine.isPlaying) Pipeline.emit(EVENTS.UI_PLAY_PAUSE);
        } else {
          startWorkout();
        }
      });
      
      trackLibrary.appendChild(item);
    });
  }
  
  function highlightActiveLibraryTrack() {
    const items = trackLibrary.querySelectorAll('.track-item');
    items.forEach((item, index) => {
      if (index === activeTrackIndex) {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });
  }

  // --- SYNTHESIZE ML SPECTROGRAM ANALYSIS (MP3 UPLOADER) ---

  function handleTrackUpload(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    mlScannerOverlay.classList.add('active');
    mlScannerProgressBar.style.width = '0%';
    mlScannerLog.innerText = "Extracting binary file metadata...";
    
    Pipeline.emit(EVENTS.UI_START_WORKOUT); // Initialize context
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const arrayBuffer = e.target.result;
        mlScannerLog.innerText = "Decoding audio container channels...";
        mlScannerProgressBar.style.width = '40%';
        
        const audioBuffer = await djEngine.audioCtx.decodeAudioData(arrayBuffer);
        mlScannerLog.innerText = "Running CNN beat extraction & energy segmentation...";
        mlScannerProgressBar.style.width = '75%';
        
        const analysis = djEngine.analyzeAudioBuffer(audioBuffer);
        mlScannerLog.innerText = "Registering dynamic section markers...";
        mlScannerProgressBar.style.width = '95%';
        
        const trackTitle = file.name.split('.')[0] || "Custom Upload";
        const newTrack = {
          id: `custom_${Date.now()}`,
          title: trackTitle,
          artist: "Uploaded Track",
          genre: "User Beat (Auto Scanned)",
          bpm: analysis.bpm,
          url: URL.createObjectURL(file),
          sections: analysis.sections,
          chunks: analysis.chunks,
          energy: 0.7,
          description: "Local file dynamically analyzed by AI engine.",
          isAnalyzed: true
        };
        
        TRACKS.push(newTrack);
        activeTrackIndex = TRACKS.length - 1;
        renderTrackLibrary();
        
        const dropSec = Array.isArray(analysis.sections)
          ? analysis.sections.find(s => s.type === 'drop')
          : analysis.sections.drop;
        const dropStart = dropSec ? dropSec.start : 'N/A';
        logToConsole(`[ML Model] Dynamic analysis complete! Detected BPM: ${analysis.bpm}. Peak Drop starts at ${dropStart}s.`, "ai");
        
        mlScannerProgressBar.style.width = '100%';
        setTimeout(() => {
          mlScannerOverlay.classList.remove('active');
          Pipeline.emit(EVENTS.UI_SET_TRACK, { track: newTrack });
          if (isWorkoutRunning) {
            if (!djEngine.isPlaying) Pipeline.emit(EVENTS.UI_PLAY_PAUSE);
          } else {
            startWorkout();
          }
        }, 300);
        
      } catch (err) {
        logToConsole("Dynamic ML Analysis failed: " + err.message, "warn");
        mlScannerOverlay.classList.remove('active');
      }
    };
    
    reader.readAsArrayBuffer(file);
  }

  // --- WATCH AND EQUALIZER UI UPDATES ---

  function updateWatchUI(state) {
    if (!state.currentTrack) return;
    
    // Set title text
    watchTrackTitle.innerText = `${state.currentTrack.title} - ${state.currentTrack.artist}`;
    
    // Play/Pause icon check
    if (state.isPlaying) {
      btnWatchPlayPause.innerText = "⏸";
    } else {
      btnWatchPlayPause.innerText = "▶";
    }
    
    // Playback Rate visual
    const scalingP = Math.round(state.playbackRate * 100);
    visPlaybackRate.innerText = `${scalingP}% Tempo (${state.playbackRate.toFixed(2)}x Speed)`;
    
    // Track sections highlighting on dashboard timeline labels
    secIntro.style.color = state.currentSection === 'intro' ? 'var(--accent-cyan)' : 'var(--text-muted)';
    secVerse.style.color = state.currentSection === 'verse' ? 'var(--accent-cyan)' : 'var(--text-muted)';
    secDrop.style.color = state.currentSection === 'drop' ? 'var(--accent-pink)' : 'var(--text-muted)';
    secCooldown.style.color = state.currentSection === 'cooldown' ? 'var(--accent-green)' : 'var(--text-muted)';
    
    // Display AI Match Confidence
    // Confidence calc remains in engine but state update moves here
    const confidence = djEngine.getMatchConfidence();
    const statusLine = document.getElementById('statusIndicator');
    statusLine.innerHTML = `AI Match: <span style="color: ${confidence > 80 ? 'var(--accent-green)' : (confidence > 50 ? 'var(--accent-cyan)' : 'var(--accent-pink)')}">${confidence}% Confidence</span>`;

    // Watch status bar update
    if (state.isTransitioning) {
      watchDjStatus.innerText = "AI TRANSITION ACTIVE";
      watchDjStatus.style.color = "var(--accent-pink)";
    } else if (state.isSynthFallbackActive) {
      watchDjStatus.innerText = "AI SYNTH GENERATIVE";
      watchDjStatus.style.color = "var(--accent-violet)";
    } else {
      watchDjStatus.innerText = `AI DJ: ${state.currentSection.toUpperCase()}`;
      watchDjStatus.style.color = "var(--accent-cyan)";
    }
  }

  // --- AUDIO EQUALIZER CANVAS VISUALIZER ---
  
  function resizeCanvas() {
    canvasEqualizer.width = canvasEqualizer.parentElement.clientWidth;
    canvasEqualizer.height = canvasEqualizer.parentElement.clientHeight;
  }
  
  function startVisualizer() {
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
    }
    
    const bufferLength = djEngine.analyserNode ? djEngine.analyserNode.frequencyBinCount : 128;
    const dataArray = new Uint8Array(bufferLength);
    
    function draw() {
      animationFrameId = requestAnimationFrame(draw);
      
      const width = canvasEqualizer.width;
      const height = canvasEqualizer.height;
      
      ctxEq.fillStyle = '#020306';
      ctxEq.fillRect(0, 0, width, height);
      
      if (!djEngine.isPlaying) {
        ctxEq.lineWidth = 2;
        ctxEq.strokeStyle = 'rgba(0, 242, 254, 0.2)';
        ctxEq.beginPath();
        ctxEq.moveTo(0, height / 2);
        ctxEq.lineTo(width, height / 2);
        ctxEq.stroke();
        return;
      }
      
      if (djEngine.isSynthFallbackActive) {
        ctxEq.lineWidth = 3;
        ctxEq.strokeStyle = djEngine.currentSection === 'drop' ? 'var(--accent-pink)' : 'var(--accent-cyan)';
        
        ctxEq.beginPath();
        const sliceWidth = width / 60;
        let x = 0;
        const beatMod = (djEngine.synthStep % 4) === 0 ? 1 : 0.3;
        
        for (let i = 0; i < 60; i++) {
          const angle = (i / 60) * Math.PI * 8;
          const amplitude = (height / 3) * Math.sin(angle + Date.now() / 80) * beatMod * (Math.random() * 0.4 + 0.6);
          const y = height / 2 + amplitude;
          if (i === 0) ctxEq.moveTo(x, y);
          else ctxEq.lineTo(x, y);
          x += sliceWidth;
        }
        ctxEq.stroke();
        
      } else {
        djEngine.analyserNode.getByteFrequencyData(dataArray);
        const barWidth = (width / bufferLength) * 2.5;
        let x = 0;
        for (let i = 0; i < bufferLength; i++) {
          const barHeight = dataArray[i];
          let color = '138, 43, 226';
          if (djEngine.currentSection === 'drop') color = '255, 46, 99';
          else if (djEngine.currentSection === 'cooldown') color = '0, 255, 135';
          else if (djEngine.currentSection === 'intro') color = '0, 242, 254';
          ctxEq.fillStyle = `rgba(${color}, ${barHeight / 255})`;
          ctxEq.fillRect(x, height - barHeight / 2, barWidth - 1, barHeight / 2);
          x += barWidth;
        }
      }
    }
    draw();
  }

  // --- TIMELINE INTERACTIVE DRAGGING / SCRUBBING ---
  const djTimeline = document.querySelector('.dj-timeline');
  
  function handleTimelineScrub(e) {
    const rect = djTimeline.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, offsetX / rect.width));
    timelineProgress.style.width = `${percent * 100}%`;
    Pipeline.emit(EVENTS.UI_SEEK, { percent });
  }
  
  djTimeline.addEventListener('mousedown', (e) => {
    if (!isWorkoutRunning) return;
    isDraggingTimeline = true;
    handleTimelineScrub(e);
  });
  
  window.addEventListener('mousemove', (e) => {
    if (isDraggingTimeline) handleTimelineScrub(e);
  });
  
  window.addEventListener('mouseup', () => {
    isDraggingTimeline = false;
  });

  djTimeline.addEventListener('touchstart', (e) => {
    if (!isWorkoutRunning) return;
    isDraggingTimeline = true;
    handleTimelineScrub(e.touches[0]);
  }, { passive: true });
  
  window.addEventListener('touchmove', (e) => {
    if (isDraggingTimeline) handleTimelineScrub(e.touches[0]);
  }, { passive: true });
  
  window.addEventListener('touchend', () => {
    isDraggingTimeline = false;
  });

  // --- AUDIO EQUALIZER CANVAS VISUALIZER ---
  
  function resizeCanvas() {
    canvasEqualizer.width = canvasEqualizer.parentElement.clientWidth;
    canvasEqualizer.height = canvasEqualizer.parentElement.clientHeight;
  }
  
  function startVisualizer() {
    if (animationFrameId) {
      cancelAnimationFrame(animationFrameId);
    }
    
    const bufferLength = djEngine.analyserNode ? djEngine.analyserNode.frequencyBinCount : 128;
    const dataArray = new Uint8Array(bufferLength);
    
    function draw() {
      animationFrameId = requestAnimationFrame(draw);
      
      // Clear canvas
      ctxEq.clearRect(0, 0, canvasEqualizer.width, canvasEqualizer.height);
      
      if (!djEngine.isPlaying) {
        // Draw flat line if not playing
        ctxEq.beginPath();
        ctxEq.moveTo(0, canvasEqualizer.height / 2);
        ctxEq.lineTo(canvasEqualizer.width, canvasEqualizer.height / 2);
        ctxEq.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctxEq.lineWidth = 2;
        ctxEq.stroke();
        return;
      }
      
      if (djEngine.isSynthFallbackActive) {
        // Draw generative synth pulses
        ctxEq.strokeStyle = djEngine.currentSection === 'drop' ? 'var(--accent-pink)' : 'var(--accent-cyan)';
        ctxEq.lineWidth = 3;
        ctxEq.beginPath();
        
        const centerH = canvasEqualizer.height / 2;
        const beatMod = (djEngine.synthStep % 4) === 0 ? 1 : 0.3;
        
        for (let i = 0; i < canvasEqualizer.width; i += 8) {
          const y = centerH + Math.sin(i * 0.05 + Date.now() * 0.01) * 35 * beatMod;
          if (i === 0) ctxEq.moveTo(i, y);
          else ctxEq.lineTo(i, y);
        }
        ctxEq.stroke();
      } else {
        // Draw standard music spectrum from Web Audio Analyser
        djEngine.analyserNode.getByteFrequencyData(dataArray);
        
        const barWidth = (canvasEqualizer.width / bufferLength) * 2.5;
        let barHeight;
        let x = 0;
        
        for (let i = 0; i < bufferLength; i++) {
          barHeight = dataArray[i] * 0.6;
          
          let color = '0, 242, 254'; // cyan
          if (djEngine.currentSection === 'drop') color = '255, 46, 99';
          else if (djEngine.currentSection === 'cooldown') color = '0, 255, 135';
          else if (djEngine.currentSection === 'intro') color = '0, 242, 254';
          
          ctxEq.fillStyle = `rgba(${color}, ${0.15 + (barHeight / 180)})`;
          ctxEq.fillRect(x, canvasEqualizer.height - barHeight, barWidth - 2, barHeight);
          
          x += barWidth;
        }
      }
    }
    
    draw();
  }

  // Listen for AI DJ Reasoning events to update the UI banner
  const djReasoningText = document.getElementById('djReasoningText');
  window.addEventListener('ai-dj-reasoning', (e) => {
    if (djReasoningText && e.detail) {
      const { from, to, style, reason } = e.detail;
      djReasoningText.innerHTML = `Crossfaded with <strong>${style.toUpperCase()}</strong>: "${from}" &rarr; "${to}". <br/><em>Reason: ${reason}</em>`;
    }
  });
});
