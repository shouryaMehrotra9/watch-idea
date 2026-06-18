/**
 * HeartBeat DJ - Central Event Pipeline
 * Implements a Pub/Sub pattern to decouple Sensors, AI Engine, and UI.
 */
class EventBus {
    constructor() {
        this.events = {};
    }

    /**
     * Subscribe to an event
     * @param {string} eventName 
     * @param {function} callback 
     */
    on(eventName, callback) {
        if (!this.events[eventName]) {
            this.events[eventName] = [];
        }
        this.events[eventName].push(callback);
    }

    /**
     * Unsubscribe from an event
     * @param {string} eventName 
     * @param {function} callback 
     */
    off(eventName, callback) {
        if (!this.events[eventName]) return;
        this.events[eventName] = this.events[eventName].filter(cb => cb !== callback);
    }

    /**
     * Emit an event to all subscribers
     * @param {string} eventName 
     * @param {any} data 
     */
    emit(eventName, data) {
        if (!this.events[eventName]) return;
        this.events[eventName].forEach(callback => {
            try {
                callback(data);
            } catch (err) {
                console.error(`Error in EventBus listener for "${eventName}":`, err);
            }
        });
    }
}

// Global Pipeline Instance
window.Pipeline = new EventBus();

// Standardized Event Constants
window.EVENTS = {
    // SENSORS -> ENGINE/UI
    BIOMETRIC_UPDATE: 'biometric_update', // { bpm: number, source: string }
    
    // UI -> ENGINE
    UI_PLAY_PAUSE: 'ui_play_pause',
    UI_NEXT_TRACK: 'ui_next_track',
    UI_PREV_TRACK: 'ui_prev_track',
    UI_SEEK: 'ui_seek', // { percent: number }
    UI_SET_TRACK: 'ui_set_track', // { track: object }
    UI_START_WORKOUT: 'ui_start_workout',
    
    // ENGINE -> UI
    ENGINE_STATE_CHANGE: 'engine_state_change', // { state: object }
    ENGINE_LOG: 'engine_log', // { message: string, type: string }
    ENGINE_TRACK_CHANGE: 'engine_track_change', // { trackId: string }
    ENGINE_HAPTIC: 'engine_haptic', // { duration: number }
    
    // DATA SCIENCE / ML
    ML_ANALYSIS_COMPLETE: 'ml_analysis_complete' // { trackId: string, analysis: object }
};
