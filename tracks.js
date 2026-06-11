const TRACKS = [
  {
    id: "stan",
    title: "Stan (feat. Dido)",
    artist: "Eminem",
    genre: "Hip-Hop / Story",
    bpm: 80,
    zone: "warmup",
    url: "Stan (feat. Dido) - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 18, label: "Dido Chorus Intro", energy: 0.3 },
      verse: { start: 18, end: 60, label: "Eminem Letter Verse", energy: 0.5 },
      drop: { start: 160, end: 200, label: "Rainy Peak Chorus", energy: 0.75 },
      cooldown: { start: 240, end: 300, label: "Outro Fade", energy: 0.3 }
    },
    energy: 0.4,
    description: "Atmospheric storytelling. Aggressive third verse drop fits cardio builds."
  },
  {
    id: "lose_yourself",
    title: "Lose Yourself",
    artist: "Eminem",
    genre: "Rap / Rock Anthem",
    bpm: 86,
    zone: "warmup",
    url: "Lose Yourself - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 30, label: "Piano Buildup", energy: 0.5 },
      verse: { start: 30, end: 59, label: "Snap Back Verse", energy: 0.65 },
      drop: { start: 59, end: 90, label: "Lose Yourself Chorus", energy: 0.85 },
      cooldown: { start: 270, end: 320, label: "Piano Outro", energy: 0.4 }
    },
    energy: 0.7,
    description: "Iconic motivational anthem. Excellent for steady warmup builds."
  },
  {
    id: "the_way_i_am",
    title: "The Way I Am",
    artist: "Eminem",
    genre: "Rap / Tense",
    bpm: 87,
    zone: "warmup",
    url: "The Way I Am - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 10, label: "Piano Loop Intro", energy: 0.4 },
      verse: { start: 10, end: 50, label: "Heavy Rhythmic Verse", energy: 0.65 },
      drop: { start: 50, end: 72, label: "The Way I Am Chorus", energy: 0.80 },
      cooldown: { start: 250, end: 290, label: "Outro Fade", energy: 0.4 }
    },
    energy: 0.65,
    description: "Heavy, dark piano loop providing a steady pace for prep jogging."
  },
  {
    id: "eight_mile",
    title: "8 Mile",
    artist: "Eminem",
    genre: "Rap / Story",
    bpm: 88,
    zone: "warmup",
    url: "8 Mile - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 15, label: "Train Tracks Intro", energy: 0.4 },
      verse: { start: 15, end: 55, label: "Walk of Life Verse", energy: 0.55 },
      drop: { start: 55, end: 90, label: "8 Mile Road Chorus", energy: 0.70 },
      cooldown: { start: 240, end: 280, label: "Outro Loop", energy: 0.35 }
    },
    energy: 0.5,
    description: "Steady boom-bap rhythm ideal for pre-workout pacing."
  },
  {
    id: "business",
    title: "Business",
    artist: "Eminem",
    genre: "Rap / Bouncy",
    bpm: 90,
    zone: "warmup",
    url: "Business (Album Version) - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 14, label: "Cartoon Speech", energy: 0.4 },
      verse: { start: 14, end: 46, label: "Batman & Robin Verse", energy: 0.60 },
      drop: { start: 46, end: 78, label: "Business Chorus", energy: 0.75 },
      cooldown: { start: 230, end: 250, label: "Outro Laugh", energy: 0.3 }
    },
    energy: 0.6,
    description: "Upbeat and bouncy cartoonish flow that elevates warmup pace."
  },
  {
    id: "white_america",
    title: "White America",
    artist: "Eminem",
    genre: "Rap / Protest",
    bpm: 96,
    zone: "warmup",
    url: "White America (Album Version) - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 20, label: "Buildup Speech", energy: 0.5 },
      verse: { start: 20, end: 60, label: "Marching Verse", energy: 0.65 },
      drop: { start: 60, end: 95, label: "Aggressive Chorus", energy: 0.80 },
      cooldown: { start: 280, end: 320, label: "Outro Speech", energy: 0.4 }
    },
    energy: 0.6,
    description: "Marching-band style rhythm perfect for high-intensity warmup phases."
  },
  {
    id: "good_guy",
    title: "Good Guy (feat. Jessie Reyez)",
    artist: "Eminem",
    genre: "Rap / Ambient",
    bpm: 76,
    zone: "warmup",
    url: "Eminem feat. Jessie Reyez - Good Guy (music7s.live).mp3",
    sections: {
      intro: { start: 0, end: 10, label: "Ambient Intro", energy: 0.3 },
      verse: { start: 10, end: 32, label: "Eminem Verse", energy: 0.4 },
      drop: { start: 32, end: 60, label: "Jessie Vocal Chorus", energy: 0.5 },
      cooldown: { start: 110, end: 140, label: "Melancholy Outro", energy: 0.3 }
    },
    energy: 0.35,
    description: "Chill, ambient vocal texture perfect for recovery and cool downs."
  },
  {
    id: "till_i_collapse",
    title: "Till I Collapse (feat. Nate Dogg)",
    artist: "Eminem",
    genre: "Rap / Metal",
    bpm: 111,
    zone: "cardio",
    url: "Till I Collapse (feat. Nate Dogg) - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 22, label: "Buildup Speech", energy: 0.5 },
      verse: { start: 22, end: 54, label: "Marshall Verse", energy: 0.75 },
      drop: { start: 54, end: 85, label: "Nate Dogg Hook (Drop!)", energy: 0.90 },
      cooldown: { start: 240, end: 290, label: "Clapping Outro", energy: 0.45 }
    },
    energy: 0.85,
    description: "Legendary workout track. Nate Dogg hook drives peak cardio."
  },
  {
    id: "venom",
    title: "Venom (Movie Theme)",
    artist: "Eminem",
    genre: "Rap / Dark",
    bpm: 120,
    zone: "cardio",
    url: "Eminem_Venom_Music_From_The_Motion.mp3",
    sections: {
      intro: { start: 0, end: 12, label: "Dark Intro", energy: 0.45 },
      verse: { start: 12, end: 42, label: "Knock-Knock Verse", energy: 0.70 },
      drop: { start: 42, end: 72, label: "V-V-Venom Chorus", energy: 0.85 },
      cooldown: { start: 210, end: 260, label: "End Theme Outro", energy: 0.4 }
    },
    energy: 0.78,
    description: "Dark, energetic beat perfect for mid-pace cardio intervals."
  },
  {
    id: "rap_god",
    title: "Rap God",
    artist: "Eminem",
    genre: "Rap / Speed",
    bpm: 148,
    zone: "peak",
    url: "Rap God - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 25, label: "Beat Buildup", energy: 0.5 },
      verse: { start: 25, end: 70, label: "Fast Verse", energy: 0.75 },
      drop: { start: 266, end: 310, label: "⚡ Supersonic Fast Rap! ⚡", energy: 0.98 },
      cooldown: { start: 310, end: 350, label: "Outro Beat", energy: 0.5 }
    },
    energy: 0.98,
    description: "High-intensity verbal sprint. Cues directly to supersonic drop."
  },
  {
    id: "lucky_you",
    title: "Lucky You (feat. Joyner Lucas)",
    artist: "Eminem",
    genre: "Rap / Trap Speed",
    bpm: 150,
    zone: "peak",
    url: "Lucky You (feat. Джойнер Лукас) - Eminem.m4a",
    sections: {
      intro: { start: 0, end: 12, label: "Tense Intro", energy: 0.5 },
      verse: { start: 12, end: 40, label: "Joyner Lucas Rapid Verse", energy: 0.75 },
      drop: { start: 106, end: 138, label: "Eminem Speedy Drop", energy: 0.95 },
      cooldown: { start: 200, end: 242, label: "Beat Fades", energy: 0.45 }
    },
    energy: 0.95,
    description: "Frenetic double-time trap beat for peak anaerobic sprints."
  }
];

// Export for usage in ES6 modules or window scope
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TRACKS;
} else {
  window.TRACKS = TRACKS;
}
