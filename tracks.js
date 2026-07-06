const TRACKS = [
  {
    "id": "stan",
    "title": "Stan (feat. Dido)",
    "artist": "Eminem",
    "genre": "Hip-Hop / Story",
    "bpm": 80,
    "zone": "warmup",
    "url": "Stan (feat. Dido) - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 18,
        "label": "Dido Chorus Intro",
        "energy": 0.3
      },
      "verse": {
        "start": 18,
        "end": 60,
        "label": "Eminem Letter Verse",
        "energy": 0.5
      },
      "drop": {
        "start": 160,
        "end": 200,
        "label": "Rainy Peak Chorus",
        "energy": 0.75
      },
      "cooldown": {
        "start": 240,
        "end": 300,
        "label": "Outro Fade",
        "energy": 0.3
      }
    },
    "energy": 0.4,
    "description": "Atmospheric storytelling. Aggressive third verse drop fits cardio builds."
  },
  {
    "id": "lose_yourself",
    "title": "Lose Yourself",
    "artist": "Eminem",
    "genre": "Rap / Rock Anthem",
    "bpm": 86,
    "zone": "warmup",
    "url": "Lose Yourself - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 30,
        "label": "Piano Buildup",
        "energy": 0.5
      },
      "verse": {
        "start": 30,
        "end": 59,
        "label": "Snap Back Verse",
        "energy": 0.65
      },
      "drop": {
        "start": 59,
        "end": 90,
        "label": "Lose Yourself Chorus",
        "energy": 0.85
      },
      "cooldown": {
        "start": 270,
        "end": 320,
        "label": "Piano Outro",
        "energy": 0.4
      }
    },
    "energy": 0.7,
    "description": "Iconic motivational anthem. Excellent for steady warmup builds."
  },
  {
    "id": "the_way_i_am",
    "title": "The Way I Am",
    "artist": "Eminem",
    "genre": "Rap / Tense",
    "bpm": 87,
    "zone": "warmup",
    "url": "The Way I Am - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 10,
        "label": "Piano Loop Intro",
        "energy": 0.4
      },
      "verse": {
        "start": 10,
        "end": 50,
        "label": "Heavy Rhythmic Verse",
        "energy": 0.65
      },
      "drop": {
        "start": 50,
        "end": 72,
        "label": "The Way I Am Chorus",
        "energy": 0.8
      },
      "cooldown": {
        "start": 250,
        "end": 290,
        "label": "Outro Fade",
        "energy": 0.4
      }
    },
    "energy": 0.65,
    "description": "Heavy, dark piano loop providing a steady pace for prep jogging."
  },
  {
    "id": "eight_mile",
    "title": "8 Mile",
    "artist": "Eminem",
    "genre": "Rap / Story",
    "bpm": 88,
    "zone": "warmup",
    "url": "8 Mile - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 15,
        "label": "Train Tracks Intro",
        "energy": 0.4
      },
      "verse": {
        "start": 15,
        "end": 55,
        "label": "Walk of Life Verse",
        "energy": 0.55
      },
      "drop": {
        "start": 55,
        "end": 90,
        "label": "8 Mile Road Chorus",
        "energy": 0.7
      },
      "cooldown": {
        "start": 240,
        "end": 280,
        "label": "Outro Loop",
        "energy": 0.35
      }
    },
    "energy": 0.5,
    "description": "Steady boom-bap rhythm ideal for pre-workout pacing."
  },
  {
    "id": "business",
    "title": "Business",
    "artist": "Eminem",
    "genre": "Rap / Bouncy",
    "bpm": 90,
    "zone": "warmup",
    "url": "Business (Album Version) - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 14,
        "label": "Cartoon Speech",
        "energy": 0.4
      },
      "verse": {
        "start": 14,
        "end": 46,
        "label": "Batman & Robin Verse",
        "energy": 0.6
      },
      "drop": {
        "start": 46,
        "end": 78,
        "label": "Business Chorus",
        "energy": 0.75
      },
      "cooldown": {
        "start": 230,
        "end": 250,
        "label": "Outro Laugh",
        "energy": 0.3
      }
    },
    "energy": 0.6,
    "description": "Upbeat and bouncy cartoonish flow that elevates warmup pace."
  },
  {
    "id": "white_america",
    "title": "White America",
    "artist": "Eminem",
    "genre": "Rap / Protest",
    "bpm": 96,
    "zone": "warmup",
    "url": "White America (Album Version) - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 20,
        "label": "Buildup Speech",
        "energy": 0.5
      },
      "verse": {
        "start": 20,
        "end": 60,
        "label": "Marching Verse",
        "energy": 0.65
      },
      "drop": {
        "start": 60,
        "end": 95,
        "label": "Aggressive Chorus",
        "energy": 0.8
      },
      "cooldown": {
        "start": 280,
        "end": 320,
        "label": "Outro Speech",
        "energy": 0.4
      }
    },
    "energy": 0.6,
    "description": "Marching-band style rhythm perfect for high-intensity warmup phases."
  },
  {
    "id": "good_guy",
    "title": "Good Guy (feat. Jessie Reyez)",
    "artist": "Eminem",
    "genre": "Rap / Ambient",
    "bpm": 76,
    "zone": "warmup",
    "url": "Eminem feat. Jessie Reyez - Good Guy (music7s.live).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 10,
        "label": "Ambient Intro",
        "energy": 0.3
      },
      "verse": {
        "start": 10,
        "end": 32,
        "label": "Eminem Verse",
        "energy": 0.4
      },
      "drop": {
        "start": 32,
        "end": 60,
        "label": "Jessie Vocal Chorus",
        "energy": 0.5
      },
      "cooldown": {
        "start": 110,
        "end": 140,
        "label": "Melancholy Outro",
        "energy": 0.3
      }
    },
    "energy": 0.35,
    "description": "Chill, ambient vocal texture perfect for recovery and cool downs."
  },
  {
    "id": "till_i_collapse",
    "title": "Till I Collapse (feat. Nate Dogg)",
    "artist": "Eminem",
    "genre": "Rap / Metal",
    "bpm": 111,
    "zone": "cardio",
    "url": "Till I Collapse (feat. Nate Dogg) - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 22,
        "label": "Buildup Speech",
        "energy": 0.5
      },
      "verse": {
        "start": 22,
        "end": 54,
        "label": "Marshall Verse",
        "energy": 0.75
      },
      "drop": {
        "start": 54,
        "end": 85,
        "label": "Nate Dogg Hook (Drop!)",
        "energy": 0.9
      },
      "cooldown": {
        "start": 240,
        "end": 290,
        "label": "Clapping Outro",
        "energy": 0.45
      }
    },
    "energy": 0.85,
    "description": "Legendary workout track. Nate Dogg hook drives peak cardio."
  },
  {
    "id": "venom",
    "title": "Venom (Movie Theme)",
    "artist": "Eminem",
    "genre": "Rap / Dark",
    "bpm": 120,
    "zone": "cardio",
    "url": "Eminem_Venom_Music_From_The_Motion.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 12,
        "label": "Dark Intro",
        "energy": 0.45
      },
      "verse": {
        "start": 12,
        "end": 42,
        "label": "Knock-Knock Verse",
        "energy": 0.7
      },
      "drop": {
        "start": 42,
        "end": 72,
        "label": "V-V-Venom Chorus",
        "energy": 0.85
      },
      "cooldown": {
        "start": 210,
        "end": 260,
        "label": "End Theme Outro",
        "energy": 0.4
      }
    },
    "energy": 0.78,
    "description": "Dark, energetic beat perfect for mid-pace cardio intervals."
  },
  {
    "id": "rap_god",
    "title": "Rap God",
    "artist": "Eminem",
    "genre": "Rap / Speed",
    "bpm": 148,
    "zone": "peak",
    "url": "Rap God - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 25,
        "label": "Beat Buildup",
        "energy": 0.5
      },
      "verse": {
        "start": 25,
        "end": 70,
        "label": "Fast Verse",
        "energy": 0.75
      },
      "drop": {
        "start": 266,
        "end": 310,
        "label": "⚡ Supersonic Fast Rap! ⚡",
        "energy": 0.98
      },
      "cooldown": {
        "start": 310,
        "end": 350,
        "label": "Outro Beat",
        "energy": 0.5
      }
    },
    "energy": 0.98,
    "description": "High-intensity verbal sprint. Cues directly to supersonic drop."
  },
  {
    "id": "lucky_you",
    "title": "Lucky You (feat. Joyner Lucas)",
    "artist": "Eminem",
    "genre": "Rap / Trap Speed",
    "bpm": 150,
    "zone": "peak",
    "url": "Lucky You (feat. Джойнер Лукас) - Eminem.m4a",
    "sections": {
      "intro": {
        "start": 0,
        "end": 12,
        "label": "Tense Intro",
        "energy": 0.5
      },
      "verse": {
        "start": 12,
        "end": 40,
        "label": "Joyner Lucas Rapid Verse",
        "energy": 0.75
      },
      "drop": {
        "start": 106,
        "end": 138,
        "label": "Eminem Speedy Drop",
        "energy": 0.95
      },
      "cooldown": {
        "start": 200,
        "end": 242,
        "label": "Beat Fades",
        "energy": 0.45
      }
    },
    "energy": 0.95,
    "description": "Frenetic double-time trap beat for peak anaerobic sprints."
  },
  {
    "id": "ringer",
    "title": "The Ringer",
    "artist": "Eminem",
    "genre": "Rap / Anger",
    "bpm": 74,
    "zone": "warmup",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/01. The Ringer.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 15,
        "label": "Tense Intro",
        "energy": 0.4
      },
      "verse": {
        "start": 15,
        "end": 120,
        "label": "Ranting Verse",
        "energy": 0.65
      },
      "drop": {
        "start": 120,
        "end": 240,
        "label": "Angry Flow Peak",
        "energy": 0.8
      },
      "cooldown": {
        "start": 300,
        "end": 337,
        "label": "Outro Fades",
        "energy": 0.3
      }
    },
    "energy": 0.65,
    "description": "Introductory track. Long, intense verses with no hook. Perfect for steady endurance jogs."
  },
  {
    "id": "greatest",
    "title": "Greatest",
    "artist": "Eminem",
    "genre": "Rap / Fast",
    "bpm": 154,
    "zone": "peak",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/02. Greatest.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 16,
        "label": "Fast Intro",
        "energy": 0.6
      },
      "verse": {
        "start": 16,
        "end": 48,
        "label": "Speedy Verse",
        "energy": 0.85
      },
      "drop": {
        "start": 48,
        "end": 80,
        "label": "Greatest Chorus (Drop)",
        "energy": 0.95
      },
      "cooldown": {
        "start": 200,
        "end": 226,
        "label": "Outro Ad-libs",
        "energy": 0.5
      }
    },
    "energy": 0.94,
    "description": "High-tempo fast rap. Driven by aggressive bass, ideal for peak sprinting periods."
  },
  {
    "id": "normal",
    "title": "Normal",
    "artist": "Eminem",
    "genre": "Rap / Story",
    "bpm": 122,
    "zone": "cardio",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/05. Normal.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 12,
        "label": "Piano Hook Intro",
        "energy": 0.45
      },
      "verse": {
        "start": 12,
        "end": 40,
        "label": "Relationship Verse",
        "energy": 0.68
      },
      "drop": {
        "start": 40,
        "end": 72,
        "label": "Normal Chorus",
        "energy": 0.82
      },
      "cooldown": {
        "start": 200,
        "end": 222,
        "label": "Beat Switch Outro",
        "energy": 0.4
      }
    },
    "energy": 0.72,
    "description": "Melodic rap style with steady bounce. Great pacing for standard cardio jogging."
  },
  {
    "id": "stepping_stone",
    "title": "Stepping Stone",
    "artist": "Eminem",
    "genre": "Rap / Reflective",
    "bpm": 92,
    "zone": "warmup",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/07. Stepping Stone.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 20,
        "label": "Soul Sample Intro",
        "energy": 0.45
      },
      "verse": {
        "start": 20,
        "end": 60,
        "label": "Apologetic Verse",
        "energy": 0.6
      },
      "drop": {
        "start": 60,
        "end": 95,
        "label": "Stepping Stone Chorus",
        "energy": 0.8
      },
      "cooldown": {
        "start": 280,
        "end": 309,
        "label": "Choir Outro",
        "energy": 0.4
      }
    },
    "energy": 0.65,
    "description": "Reflective track with dynamic choral elements. Ideal for upper-warmup jogging."
  },
  {
    "id": "fall",
    "title": "Fall",
    "artist": "Eminem",
    "genre": "Rap / Dark",
    "bpm": 86,
    "zone": "warmup",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/09. Fall.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 12,
        "label": "Justin Vernon Intro",
        "energy": 0.4
      },
      "verse": {
        "start": 12,
        "end": 48,
        "label": "Aggressive Rant",
        "energy": 0.6
      },
      "drop": {
        "start": 48,
        "end": 82,
        "label": "Fall Chorus (Drop)",
        "energy": 0.78
      },
      "cooldown": {
        "start": 240,
        "end": 262,
        "label": "Outro Fades",
        "energy": 0.35
      }
    },
    "energy": 0.6,
    "description": "Dark synth loop with punchy kick drum, creating a steady recovery stride."
  },
  {
    "id": "kamikaze_track",
    "title": "Kamikaze",
    "artist": "Eminem",
    "genre": "Rap / Energetic",
    "bpm": 160,
    "zone": "peak",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/10. Kamikaze.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 14,
        "label": "Plane Crash Intro",
        "energy": 0.5
      },
      "verse": {
        "start": 14,
        "end": 44,
        "label": "Frenetic Verse",
        "energy": 0.8
      },
      "drop": {
        "start": 44,
        "end": 74,
        "label": "Fack Scratch Chorus",
        "energy": 0.95
      },
      "cooldown": {
        "start": 200,
        "end": 216,
        "label": "Outro Fades",
        "energy": 0.4
      }
    },
    "energy": 0.92,
    "description": "Fast-cut bouncy trap beat, featuring rapid vocal transitions. Excellent for peak intervals."
  },
  {
    "id": "nice_guy",
    "title": "Nice Guy (feat. Jessie Reyez)",
    "artist": "Eminem",
    "genre": "Rap / Screaming",
    "bpm": 80,
    "zone": "warmup",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/11. Nice Guy (feat. Jessie Reyez).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 10,
        "label": "Jessie Vocal Intro",
        "energy": 0.35
      },
      "verse": {
        "start": 10,
        "end": 32,
        "label": "Marshall Screaming",
        "energy": 0.55
      },
      "drop": {
        "start": 32,
        "end": 60,
        "label": "Nice Guy Hook",
        "energy": 0.7
      },
      "cooldown": {
        "start": 130,
        "end": 150,
        "label": "Outro Fades",
        "energy": 0.3
      }
    },
    "energy": 0.5,
    "description": "Experimental emotional track. Rhythmic vocal dynamics fit recovery runs."
  },
  {
    "id": "good_guy_kamikaze",
    "title": "Good Guy (feat. Jessie Reyez) - Album Cut",
    "artist": "Eminem",
    "genre": "Rap / Ambient",
    "bpm": 76,
    "zone": "warmup",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/12. Good Guy (feat. Jessie Reyez).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 10,
        "label": "Ambient Intro",
        "energy": 0.3
      },
      "verse": {
        "start": 10,
        "end": 32,
        "label": "Marshall Verse",
        "energy": 0.4
      },
      "drop": {
        "start": 32,
        "end": 60,
        "label": "Jessie Vocal Chorus",
        "energy": 0.5
      },
      "cooldown": {
        "start": 110,
        "end": 142,
        "label": "Melancholy Outro",
        "energy": 0.3
      }
    },
    "energy": 0.35,
    "description": "Album cut version of Good Guy. Ambient textures ideal for steady warmups."
  },
  {
    "id": "venom_album",
    "title": "Venom (Album Version)",
    "artist": "Eminem",
    "genre": "Rap / Dark",
    "bpm": 120,
    "zone": "cardio",
    "url": "Eminem - Kamikaze (2018) Mp3 (320kbps) [Hunter]/Eminem - Kamikaze (2018)/13. Venom (Music From the Motion Picture).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 12,
        "label": "Dark Intro",
        "energy": 0.45
      },
      "verse": {
        "start": 12,
        "end": 42,
        "label": "Knock-Knock Verse",
        "energy": 0.7
      },
      "drop": {
        "start": 42,
        "end": 72,
        "label": "V-V-Venom Chorus",
        "energy": 0.85
      },
      "cooldown": {
        "start": 210,
        "end": 269,
        "label": "End Theme Outro",
        "energy": 0.4
      }
    },
    "energy": 0.78,
    "description": "Official album version of Venom. Mid-tempo bass drives solid cardio runs."
  },
  {
    "id": "premonition",
    "title": "Premonition (Intro)",
    "artist": "Eminem",
    "genre": "Rap / Dark",
    "bpm": 82,
    "zone": "warmup",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/01. Premonition (Intro).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 25,
        "label": "Nikki Grier Vocal",
        "energy": 0.4
      },
      "verse": {
        "start": 25,
        "end": 85,
        "label": "Spitting Fire Verse",
        "energy": 0.7
      },
      "drop": {
        "start": 85,
        "end": 140,
        "label": "Tense Beat Sweep",
        "energy": 0.8
      },
      "cooldown": {
        "start": 160,
        "end": 173,
        "label": "Thunder Outro",
        "energy": 0.3
      }
    },
    "energy": 0.58,
    "description": "Introductory track. Powerful, swelling orchestrations set a solid starting tempo."
  },
  {
    "id": "unaccommodating",
    "title": "Unaccommodating (feat. Young M.A)",
    "artist": "Eminem",
    "genre": "Rap / Trap",
    "bpm": 150,
    "zone": "peak",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/02. Unaccommodating (feat. Young M.A).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 10,
        "label": "Eerie Bells",
        "energy": 0.5
      },
      "verse": {
        "start": 10,
        "end": 55,
        "label": "Young M.A Smooth Flow",
        "energy": 0.72
      },
      "drop": {
        "start": 55,
        "end": 110,
        "label": "Eminem Fast Verse (Drop)",
        "energy": 0.95
      },
      "cooldown": {
        "start": 200,
        "end": 218,
        "label": "Clock ticking Outro",
        "energy": 0.4
      }
    },
    "energy": 0.9,
    "description": "Fast-paced trap song. Eminem's high-speed verse matches high peak sprinting."
  },
  {
    "id": "you_gon_learn",
    "title": "You Gon' Learn",
    "artist": "Eminem",
    "genre": "Rap / Soul",
    "bpm": 84,
    "zone": "warmup",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/03. You Gon’ Learn (feat. Royce Da 5'9' and White Gold).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 20,
        "label": "White Gold Vocal Hook",
        "energy": 0.45
      },
      "verse": {
        "start": 20,
        "end": 60,
        "label": "Royce Da 5'9 Verse",
        "energy": 0.65
      },
      "drop": {
        "start": 60,
        "end": 120,
        "label": "Marshall Mathers Verse (Drop)",
        "energy": 0.8
      },
      "cooldown": {
        "start": 280,
        "end": 304,
        "label": "Soul Outro",
        "energy": 0.45
      }
    },
    "energy": 0.62,
    "description": "Soul-sample track with heavy boom-bap drums. Excellent for steady-pace warmup splits."
  },
  {
    "id": "those_kinda_nights",
    "title": "Those Kinda Nights (feat. Ed Sheeran)",
    "artist": "Eminem",
    "genre": "Rap / Dance",
    "bpm": 126,
    "zone": "cardio",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/05. Those Kinda Nights (feat. Ed Sheeran).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 12,
        "label": "Ed Sheeran Chorus Intro",
        "energy": 0.5
      },
      "verse": {
        "start": 12,
        "end": 40,
        "label": "Slim Shady Club Verse",
        "energy": 0.72
      },
      "drop": {
        "start": 40,
        "end": 72,
        "label": "Ed Sheeran Chorus (Drop)",
        "energy": 0.88
      },
      "cooldown": {
        "start": 160,
        "end": 177,
        "label": "Club Outro Fades",
        "energy": 0.4
      }
    },
    "energy": 0.8,
    "description": "Club-friendly dance track. ed Sheeran's hook provides a high-energy cardio run rhythm."
  },
  {
    "id": "in_too_deep",
    "title": "In Too Deep",
    "artist": "Eminem",
    "genre": "Rap / Pop",
    "bpm": 120,
    "zone": "cardio",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/06. In Too Deep.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 15,
        "label": "Guitar Loop",
        "energy": 0.4
      },
      "verse": {
        "start": 15,
        "end": 45,
        "label": "Rhythmic Verse",
        "energy": 0.6
      },
      "drop": {
        "start": 45,
        "end": 78,
        "label": "In Too Deep Chorus",
        "energy": 0.78
      },
      "cooldown": {
        "start": 180,
        "end": 194,
        "label": "Acoustic Outro",
        "energy": 0.45
      }
    },
    "energy": 0.65,
    "description": "Guitar-driven melodic pop rap track. Perfect for maintaining standard cardio splits."
  },
  {
    "id": "godzilla_album",
    "title": "Godzilla (feat. Juice WRLD) - Album Cut",
    "artist": "Eminem",
    "genre": "Rap / Trap",
    "bpm": 166,
    "zone": "peak",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/07. Godzilla (feat. Juice WRLD).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 11,
        "label": "Monster Laugh",
        "energy": 0.55
      },
      "verse": {
        "start": 11,
        "end": 34,
        "label": "Juice WRLD Chorus",
        "energy": 0.85
      },
      "drop": {
        "start": 140,
        "end": 180,
        "label": "⚡ Supersonic Rap Sprint! ⚡",
        "energy": 0.99
      },
      "cooldown": {
        "start": 180,
        "end": 210,
        "label": "Outro Fades",
        "energy": 0.45
      }
    },
    "energy": 0.99,
    "description": "Official album version of Godzilla. The supersonic fast-rap is perfect for peak sprinting."
  },
  {
    "id": "darkness",
    "title": "Darkness",
    "artist": "Eminem",
    "genre": "Rap / Melancholy",
    "bpm": 75,
    "zone": "warmup",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/08. Darkness.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 28,
        "label": "Simon & Garfunkel Loop",
        "energy": 0.3
      },
      "verse": {
        "start": 28,
        "end": 70,
        "label": "Double-Entendre Verse",
        "energy": 0.42
      },
      "drop": {
        "start": 70,
        "end": 105,
        "label": "Hello Darkness Chorus",
        "energy": 0.55
      },
      "cooldown": {
        "start": 300,
        "end": 337,
        "label": "News Report Outro",
        "energy": 0.3
      }
    },
    "energy": 0.38,
    "description": "Slow-paced emotional storytelling. Excellent for easy walking or post-run cooldowns."
  },
  {
    "id": "leaving_heaven",
    "title": "Leaving Heaven (feat. Skylar Grey)",
    "artist": "Eminem",
    "genre": "Rap / Rock",
    "bpm": 120,
    "zone": "cardio",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/09. Leaving Heaven (feat. Skylar Grey).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 24,
        "label": "Skylar Grey Vocal Intro",
        "energy": 0.5
      },
      "verse": {
        "start": 24,
        "end": 54,
        "label": "Heavy Rock Verse",
        "energy": 0.78
      },
      "drop": {
        "start": 54,
        "end": 86,
        "label": "Leaving Heaven Chorus (Drop)",
        "energy": 0.92
      },
      "cooldown": {
        "start": 240,
        "end": 265,
        "label": "Soft Piano Outro",
        "energy": 0.4
      }
    },
    "energy": 0.82,
    "description": "Heavy, guitar-infused rap-rock track. Skylar Grey's hook provides massive cardio push."
  },
  {
    "id": "yah_yah",
    "title": "Yah Yah (feat. Royce Da 5'9', Black Thought, Q-Tip & dEnAuN)",
    "artist": "Eminem",
    "genre": "Rap / Hectic",
    "bpm": 92,
    "zone": "warmup",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/10. Yah Yah (feat. Royce Da 5'9', Black Thought, Q-Tip, and dEnAuN).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 15,
        "label": "Busta Rhymes Intro Sample",
        "energy": 0.55
      },
      "verse": {
        "start": 15,
        "end": 50,
        "label": "Royce Da 5'9 Verse",
        "energy": 0.75
      },
      "drop": {
        "start": 50,
        "end": 80,
        "label": "Yah Yah Chorus (Drop)",
        "energy": 0.85
      },
      "cooldown": {
        "start": 250,
        "end": 286,
        "label": "Scratching Outro",
        "energy": 0.4
      }
    },
    "energy": 0.72,
    "description": "Hectic old-school loop. Aggressive scratches and vocals keep jog tempos steady."
  },
  {
    "id": "stepdad",
    "title": "Stepdad",
    "artist": "Eminem",
    "genre": "Rap / Anger",
    "bpm": 96,
    "zone": "warmup",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/12. Stepdad.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 18,
        "label": "Retro Synth Intro",
        "energy": 0.45
      },
      "verse": {
        "start": 18,
        "end": 54,
        "label": "Marshall Childhood Story",
        "energy": 0.65
      },
      "drop": {
        "start": 54,
        "end": 88,
        "label": "Angry Stepdad Chorus",
        "energy": 0.82
      },
      "cooldown": {
        "start": 180,
        "end": 213,
        "label": "Outro Fades",
        "energy": 0.4
      }
    },
    "energy": 0.75,
    "description": "Aggressive beat, driving rhythmic storytelling. Fits intermediate warmup builds."
  },
  {
    "id": "marsh",
    "title": "Marsh",
    "artist": "Eminem",
    "genre": "Rap / Trap",
    "bpm": 142,
    "zone": "peak",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/13. Marsh.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 10,
        "label": "Alien Synth Intro",
        "energy": 0.5
      },
      "verse": {
        "start": 10,
        "end": 40,
        "label": "Space Flow Verse",
        "energy": 0.78
      },
      "drop": {
        "start": 40,
        "end": 72,
        "label": "Marsh Chorus (Drop)",
        "energy": 0.88
      },
      "cooldown": {
        "start": 180,
        "end": 200,
        "label": "Outro Fades",
        "energy": 0.45
      }
    },
    "energy": 0.85,
    "description": "Alien-synth trap track. Very energetic double-time flow matches peak workout sprints."
  },
  {
    "id": "never_love_again",
    "title": "Never Love Again",
    "artist": "Eminem",
    "genre": "Rap / Pop",
    "bpm": 110,
    "zone": "cardio",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/14. Never Love Again.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 16,
        "label": "Synth Chord Intro",
        "energy": 0.4
      },
      "verse": {
        "start": 16,
        "end": 48,
        "label": "Relapse/Relationship Verse",
        "energy": 0.65
      },
      "drop": {
        "start": 48,
        "end": 80,
        "label": "Heartfelt Pop Chorus",
        "energy": 0.78
      },
      "cooldown": {
        "start": 180,
        "end": 237,
        "label": "Drum Beat Swell Outro",
        "energy": 0.5
      }
    },
    "energy": 0.7,
    "description": "Melodic beat with double-entendre addiction lyrics. Fits nicely in steady cardio runs."
  },
  {
    "id": "little_engine",
    "title": "Little Engine",
    "artist": "Eminem",
    "genre": "Rap / Speed",
    "bpm": 154,
    "zone": "peak",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/15. Little Engine.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 10,
        "label": "Alfred Hitchock Speech",
        "energy": 0.5
      },
      "verse": {
        "start": 10,
        "end": 45,
        "label": "Circus Beat Verse",
        "energy": 0.8
      },
      "drop": {
        "start": 45,
        "end": 75,
        "label": "Little Engine Hook (Drop)",
        "energy": 0.92
      },
      "cooldown": {
        "start": 160,
        "end": 177,
        "label": "Alfred Outro Fades",
        "energy": 0.45
      }
    },
    "energy": 0.88,
    "description": "Unique circus-style beat with rapid tempo, creating a solid push for sprint intervals."
  },
  {
    "id": "lock_it_up",
    "title": "Lock It Up (feat. Anderson .Paak)",
    "artist": "Eminem",
    "genre": "Rap / Funky",
    "bpm": 112,
    "zone": "cardio",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/16. Lock It Up (feat. Anderson .Paak).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 12,
        "label": "Paak Melodic Intro",
        "energy": 0.55
      },
      "verse": {
        "start": 12,
        "end": 44,
        "label": "Funky Marshall Verse",
        "energy": 0.76
      },
      "drop": {
        "start": 44,
        "end": 76,
        "label": "Lock It Up Hook (Drop)",
        "energy": 0.88
      },
      "cooldown": {
        "start": 150,
        "end": 170,
        "label": "Keyboard Outro",
        "energy": 0.45
      }
    },
    "energy": 0.78,
    "description": "Funky, bass-heavy track. Anderson .Paak's hook drives steady rhythm for cardio."
  },
  {
    "id": "farewell",
    "title": "Farewell",
    "artist": "Eminem",
    "genre": "Rap / Reggae",
    "bpm": 104,
    "zone": "warmup",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/17. Farewell.mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 16,
        "label": "Reggae Guitar Sample",
        "energy": 0.4
      },
      "verse": {
        "start": 16,
        "end": 44,
        "label": "Marshall Melodic Verse",
        "energy": 0.62
      },
      "drop": {
        "start": 44,
        "end": 76,
        "label": "Farewell Chorus",
        "energy": 0.75
      },
      "cooldown": {
        "start": 220,
        "end": 247,
        "label": "Acoustic Outro",
        "energy": 0.4
      }
    },
    "energy": 0.65,
    "description": "Reggae-style beat providing a relaxed jog pace for recovery phases."
  },
  {
    "id": "no_regrets",
    "title": "No Regrets (feat. Don Toliver)",
    "artist": "Eminem",
    "genre": "Rap / Pop Trap",
    "bpm": 124,
    "zone": "cardio",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/18. No Regrets (feat. Don Toliver).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 16,
        "label": "Don Toliver Vocal Intro",
        "energy": 0.48
      },
      "verse": {
        "start": 16,
        "end": 48,
        "label": "Quiet Spitting Verse",
        "energy": 0.68
      },
      "drop": {
        "start": 48,
        "end": 80,
        "label": "Don Toliver Hook (Drop)",
        "energy": 0.84
      },
      "cooldown": {
        "start": 230,
        "end": 260,
        "label": "Piano Outro Fades",
        "energy": 0.4
      }
    },
    "energy": 0.75,
    "description": "Slow-trap pop hybrid. Don Toliver's hook keeps cardio pace steady and pleasant."
  },
  {
    "id": "i_will",
    "title": "I Will (feat. Kxng Crooked, Royce Da 5'9' & Joell Ortiz)",
    "artist": "Eminem",
    "genre": "Rap / Grime",
    "bpm": 150,
    "zone": "peak",
    "url": "Eminem - Music To Be Murdered By (2020) [320]/19. I Will (feat. Kxng Crooked, Royce Da 5'9', and Joell Ortiz).mp3",
    "sections": {
      "intro": {
        "start": 0,
        "end": 16,
        "label": "Piano Intro Sample",
        "energy": 0.5
      },
      "verse": {
        "start": 16,
        "end": 60,
        "label": "Joell Ortiz Gritty Verse",
        "energy": 0.78
      },
      "drop": {
        "start": 160,
        "end": 200,
        "label": "Eminem Verse (Drop)",
        "energy": 0.92
      },
      "cooldown": {
        "start": 280,
        "end": 302,
        "label": "Scratched Outro",
        "energy": 0.4
      }
    },
    "energy": 0.85,
    "description": "Aggressive old-school style slaughterhouse track. Excellent for peak running sprints."
  }
];

// Export for usage in ES6 modules or window scope
if (typeof module !== 'undefined' && module.exports) {
  module.exports = TRACKS;
} else {
  window.TRACKS = TRACKS;
}
