document.addEventListener('DOMContentLoaded', () => {
  // --- STATE VARIABLES ---
  let activeTrackIndex = 0;
  let workoutSeconds = 0;
  let simulatedDistance = 0.0;
  let simulatedCalories = 0;
  let isWorkoutRunning = false;
  let isDraggingTimeline = false;
  let timerIntervalId = null;
  let animationFrameId = null;
  
  // --- INSTANTIATE DJ ENGINE ---
  const djEngine = new AIDJEngine(logToConsole, updateWatchUI);
  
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
  djEngine.setHeartRate(120);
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
  }
  
  // Push initial greeting to log console
  logToConsole("Welcome to HeartBeat DJ Simulator Dashboard.", "system");
  logToConsole("AI DJ state engine loaded. Awaiting run activation.", "ai");

  // --- EVENT LISTENERS ---
  
  // Start Run Button
  btnStartWorkout.addEventListener('click', startWorkout);
  
  // Watch Play / Pause
  btnWatchPlayPause.addEventListener('click', togglePlayback);
  
  // Watch Next / Prev
  btnWatchNext.addEventListener('click', () => {
    if (isWorkoutRunning) djEngine.nextTrack();
  });
  btnWatchPrev.addEventListener('click', () => {
    if (isWorkoutRunning) djEngine.prevTrack();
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
      djEngine.nextTrack();
    }
  });

  // Slider change
  heartRateSlider.addEventListener('input', (e) => {
    const bpm = parseInt(e.target.value);
    triggerHeartRateChange(bpm);
  });
  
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

  // Audio Upload
  trackUploadInput.addEventListener('change', handleTrackUpload);

  // Watch vibration listener
  window.addEventListener('ai-dj-vibrate', (e) => {
    const duration = e.detail.duration || 1000;
    logToConsole(`Watch haptic motor active: Pulsing watch chassis for ${duration}ms.`, "system");
    watchCase.classList.add('vibrate');
    setTimeout(() => {
      watchCase.classList.remove('vibrate');
    }, duration);
  });

  // Handle auto-track switches from the engine
  window.addEventListener('ai-dj-track-changed', (e) => {
    const trackId = e.detail.trackId;
    const index = TRACKS.findIndex(t => t.id === trackId);
    if (index !== -1) {
      activeTrackIndex = index;
      highlightActiveLibraryTrack();
      logToConsole(`[AI DJ] Auto-selected track: Successfully switched interface highlight to index ${index} (${TRACKS[index].title}).`, "ai");
    }
  });

  // --- WORKOUT METRICS SIMULATOR ---
  
  function startWorkout() {
    // Initial audio trigger to unlock AudioContext
    djEngine.init();
    
    viewStart.classList.remove('active');
    viewWorkout.classList.add('active');
    isWorkoutRunning = true;
    statusIndicator.innerText = "Running";
    statusIndicator.style.color = "var(--accent-green)";
    
    logToConsole("Workout session initiated on watch. GPS connected.", "system");
    
    // Set first track
    djEngine.setTrack(TRACKS[activeTrackIndex]);
    
    // Start workout metrics increment loop
    workoutSeconds = 0;
    simulatedDistance = 0.0;
    simulatedCalories = 0;
    
    timerIntervalId = setInterval(updateWorkoutMetrics, 1000);
    
    // Play music
    djEngine.play();
    
    // Start Visualizer Canvas loop
    startVisualizer();
  }
  
  function updateWorkoutMetrics() {
    if (!djEngine.isPlaying) return;
    
    workoutSeconds++;
    
    // Format timer
    const hrs = String(Math.floor(workoutSeconds / 3600)).padStart(2, '0');
    const mins = String(Math.floor((workoutSeconds % 3600) / 60)).padStart(2, '0');
    const secs = String(workoutSeconds % 60).padStart(2, '0');
    watchStatTime.innerText = `${hrs}:${mins}:${secs}`;
    
    // Pace Calculation based on Heart Rate
    // E.g. 150 HR = 4.0 min/km (240s). 80 HR = 8.5 min/km (510s)
    // Formula: Pace (seconds per km) = 40000 / HR
    const paceSecondsPerKm = Math.round(40000 / djEngine.heartRate);
    
    // Format Pace to min:sec
    const paceMins = Math.floor(paceSecondsPerKm / 60);
    const paceSecs = String(paceSecondsPerKm % 60).padStart(2, '0');
    watchStatPace.innerText = `${paceMins}:${paceSecs} /km`;
    
    // Distance increments: speed in km/s = 1 / paceSecondsPerKm
    const distanceInc = 1 / paceSecondsPerKm;
    simulatedDistance += distanceInc;
    watchStatDist.innerText = `${simulatedDistance.toFixed(2)} km`;
    
    // Calories burned rate (higher HR = more calories)
    // Formula: Cal = HR * 0.0015 per sec
    const calorieInc = djEngine.heartRate * 0.0015;
    simulatedCalories += calorieInc;
    watchStatCal.innerText = `${Math.round(simulatedCalories)} kcal`;
    
    // Update track duration timeline progress
    if (!isDraggingTimeline) {
      if (!djEngine.isSynthFallbackActive && djEngine.audioElement.duration) {
        const percent = (djEngine.audioElement.currentTime / djEngine.audioElement.duration) * 100;
        timelineProgress.style.width = `${percent}%`;
      } else if (djEngine.isSynthFallbackActive) {
        // Simulate visual progress in synthesizer mode
        const stepPercent = ((djEngine.synthStep % 16) / 16) * 100;
        timelineProgress.style.width = `${stepPercent}%`;
      }
    }
  }

  function togglePlayback() {
    if (djEngine.isPlaying) {
      djEngine.pause();
    } else {
      djEngine.play();
    }
  }
  


  function triggerHeartRateChange(bpm) {
    bpmSliderVal.innerText = bpm;
    watchBpmVal.innerText = bpm;
    
    // Adjust heart icon pulse speed
    updateHeartAnimation(bpm);
    
    // Send rate to engine
    djEngine.setHeartRate(bpm);
    
    // Color code slider based on heart rate zones
    if (bpm >= 150) {
      heartRateSlider.className = "custom-slider sprint-active";
      // Auto active preset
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
    // BPM = beats per minute. Beats per second = BPM / 60.
    // Animation period = 60 / BPM. E.g. 120 BPM = 0.5s period.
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
        
        djEngine.setTrack(track);
        if (isWorkoutRunning) {
          djEngine.play();
        } else {
          startWorkout(); // Auto-start workout on click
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
    
    // Activate ML Scanner Overlay
    mlScannerOverlay.classList.add('active');
    mlScannerProgressBar.style.width = '0%';
    mlScannerLog.innerText = "Extracting binary file metadata...";
    
    // Initialize Web Audio Context if not initialized
    djEngine.init();
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const arrayBuffer = e.target.result;
        mlScannerLog.innerText = "Decoding audio container channels...";
        mlScannerProgressBar.style.width = '40%';
        
        // Decode raw audio channels into PCM buffer
        const audioBuffer = await djEngine.audioCtx.decodeAudioData(arrayBuffer);
        mlScannerLog.innerText = "Running CNN beat extraction & energy segmentation...";
        mlScannerProgressBar.style.width = '75%';
        
        // Run the dynamic beat-tracking and sectioning algorithm!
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
          url: URL.createObjectURL(file), // blob URL bypasses CORS
          sections: analysis.sections,
          energy: 0.7,
          description: "Local file dynamically analyzed by AI engine.",
          isAnalyzed: true // prevent re-analysis
        };
        
        TRACKS.push(newTrack);
        activeTrackIndex = TRACKS.length - 1;
        renderTrackLibrary();
        
        logToConsole(`[ML Model] Dynamic analysis complete! Detected BPM: ${analysis.bpm}. Peak Drop starts at ${analysis.sections.drop.start}s.`, "ai");
        logToConsole(`Successfully loaded ${newTrack.title} into AI library.`, "system");
        
        mlScannerProgressBar.style.width = '100%';
        setTimeout(() => {
          mlScannerOverlay.classList.remove('active');
          djEngine.setTrack(newTrack);
          if (isWorkoutRunning) {
            djEngine.play();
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

  function updateWatchUI() {
    if (!djEngine.currentTrack) return;
    
    // Set title text
    watchTrackTitle.innerText = `${djEngine.currentTrack.title} - ${djEngine.currentTrack.artist}`;
    
    // Play/Pause icon check
    if (djEngine.isPlaying) {
      btnWatchPlayPause.innerText = "⏸";
      statusIndicator.innerText = "AI DJ Playing";
    } else {
      btnWatchPlayPause.innerText = "▶";
      statusIndicator.innerText = "Paused";
    }
    
    // Playback Rate visual
    const scalingP = Math.round(djEngine.playbackRate * 100);
    visPlaybackRate.innerText = `${scalingP}% Tempo (${djEngine.playbackRate.toFixed(2)}x Speed)`;
    
    // Track sections highlighting on dashboard timeline labels
    secIntro.style.color = djEngine.currentSection === 'intro' ? 'var(--accent-cyan)' : 'var(--text-muted)';
    secVerse.style.color = djEngine.currentSection === 'verse' ? 'var(--accent-cyan)' : 'var(--text-muted)';
    secDrop.style.color = djEngine.currentSection === 'drop' ? 'var(--accent-pink)' : 'var(--text-muted)';
    secCooldown.style.color = djEngine.currentSection === 'cooldown' ? 'var(--accent-green)' : 'var(--text-muted)';
    
    // Display AI Match Confidence
    const confidence = djEngine.getMatchConfidence();
    const statusLine = document.getElementById('statusIndicator');
    statusLine.innerHTML = `AI Match: <span style="color: ${confidence > 80 ? 'var(--accent-green)' : (confidence > 50 ? 'var(--accent-cyan)' : 'var(--accent-pink)')}">${confidence}% Confidence</span>`;

    // Watch status bar update
    if (djEngine.isTransitioning) {
      watchDjStatus.innerText = "AI TRANSITION ACTIVE";
      watchDjStatus.style.color = "var(--accent-pink)";
    } else if (djEngine.isSynthFallbackActive) {
      watchDjStatus.innerText = "AI SYNTH GENERATIVE";
      watchDjStatus.style.color = "var(--accent-violet)";
    } else {
      watchDjStatus.innerText = `AI DJ: ${djEngine.currentSection.toUpperCase()}`;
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
        // Draw flat line or slow idle wave when paused
        ctxEq.lineWidth = 2;
        ctxEq.strokeStyle = 'rgba(0, 242, 254, 0.2)';
        ctxEq.beginPath();
        ctxEq.moveTo(0, height / 2);
        ctxEq.lineTo(width, height / 2);
        ctxEq.stroke();
        return;
      }
      
      if (djEngine.isSynthFallbackActive) {
        // Draw generative pattern synced to beat step (since no real MP3 frequencies)
        ctxEq.lineWidth = 3;
        ctxEq.strokeStyle = djEngine.currentSection === 'drop' ? 'var(--accent-pink)' : 'var(--accent-cyan)';
        
        ctxEq.beginPath();
        const sliceWidth = width / 60;
        let x = 0;
        
        // Create a fake jumping wave pattern based on current step
        const beatMod = (djEngine.synthStep % 4) === 0 ? 1 : 0.3;
        
        for (let i = 0; i < 60; i++) {
          const angle = (i / 60) * Math.PI * 8;
          const amplitude = (height / 3) * Math.sin(angle + Date.now() / 80) * beatMod * (Math.random() * 0.4 + 0.6);
          const y = height / 2 + amplitude;
          
          if (i === 0) {
            ctxEq.moveTo(x, y);
          } else {
            ctxEq.lineTo(x, y);
          }
          
          x += sliceWidth;
        }
        ctxEq.stroke();
        
      } else {
        // Draw real frequency bars from analyser
        djEngine.analyserNode.getByteFrequencyData(dataArray);
        
        const barWidth = (width / bufferLength) * 2.5;
        let barHeight;
        let x = 0;
        
        for (let i = 0; i < bufferLength; i++) {
          barHeight = dataArray[i];
          
          // Color changes dynamically based on active section
          let color = '138, 43, 226'; // Violet standard
          if (djEngine.currentSection === 'drop') {
            color = '255, 46, 99'; // Pink drop
          } else if (djEngine.currentSection === 'cooldown') {
            color = '0, 255, 135'; // Green cooldown
          } else if (djEngine.currentSection === 'intro') {
            color = '0, 242, 254'; // Cyan intro
          }
          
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
    
    // Update visual indicator immediately for smooth slider feedback
    timelineProgress.style.width = `${percent * 100}%`;
    
    // Request audio seek from the engine
    djEngine.seek(percent);
  }
  
  djTimeline.addEventListener('mousedown', (e) => {
    if (!isWorkoutRunning) return;
    isDraggingTimeline = true;
    handleTimelineScrub(e);
  });
  
  window.addEventListener('mousemove', (e) => {
    if (isDraggingTimeline) {
      handleTimelineScrub(e);
    }
  });
  
  window.addEventListener('mouseup', () => {
    isDraggingTimeline = false;
  });
  
  // Mobile touch support
  djTimeline.addEventListener('touchstart', (e) => {
    if (!isWorkoutRunning) return;
    isDraggingTimeline = true;
    handleTimelineScrub(e.touches[0]);
  }, { passive: true });
  
  window.addEventListener('touchmove', (e) => {
    if (isDraggingTimeline) {
      handleTimelineScrub(e.touches[0]);
    }
  }, { passive: true });
  
  window.addEventListener('touchend', () => {
    isDraggingTimeline = false;
  });
});
