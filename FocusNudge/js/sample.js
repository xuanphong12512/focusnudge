/* Sample week ending "today". Minutes only — no message or content data. */
window.SAMPLE = {
  prevWeekMinutes: 1780,
  unlocks: 41,
  sessions: 16,
  apps: [
    { id: "instagram", name: "Instagram", cat: "social", color: "#c43b6b", mark: "Ig" },
    { id: "tiktok", name: "TikTok", cat: "social", color: "#24302a", mark: "Tk" },
    { id: "youtube", name: "YouTube", cat: "entertainment", color: "#c4473a", mark: "Yt" },
    { id: "messenger", name: "Messenger", cat: "communication", color: "#2d6fbf", mark: "Ms" },
    { id: "zalo", name: "Zalo", cat: "communication", color: "#1a6fe0", mark: "Za" },
    { id: "chrome", name: "Chrome", cat: "other", color: "#3d6ad4", mark: "Ch" },
    { id: "notion", name: "Notion", cat: "study", color: "#3c4340", mark: "No" },
    { id: "canvas", name: "Canvas", cat: "study", color: "#b4232c", mark: "Cv" },
    { id: "spotify", name: "Spotify", cat: "entertainment", color: "#1f8a45", mark: "Sp" }
  ],
  /* Rolling 7 days: index 0 is six days ago, index 6 is today. */
  minutes: {
    instagram: [48, 62, 36, 80, 30, 34, 78],
    tiktok: [22, 70, 28, 36, 24, 20, 46],
    youtube: [18, 30, 16, 34, 20, 18, 26],
    messenger: [14, 16, 12, 18, 14, 16, 15],
    zalo: [8, 10, 8, 8, 10, 9, 8],
    chrome: [20, 24, 28, 16, 22, 20, 22],
    notion: [36, 12, 40, 14, 32, 38, 30],
    canvas: [16, 22, 14, 18, 12, 20, 18],
    spotify: [10, 16, 12, 14, 12, 14, 12]
  },
  /* Hours 0–23 for today. Sum matches today's app total (255). */
  hourly: [0, 0, 0, 0, 0, 0, 4, 12, 20, 16, 14, 10, 16, 8, 14, 18, 12, 8, 12, 18, 22, 26, 16, 9]
};
