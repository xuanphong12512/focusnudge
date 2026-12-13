/* Sample week ending "today". Minutes only — no message or content data. */
window.SAMPLE = {
  prevWeekMinutes: 1780,
  apps: [
    { id: "instagram", name: "Instagram", color: "#c43b6b", mark: "Ig" },
    { id: "tiktok", name: "TikTok", color: "#24302a", mark: "Tk" },
    { id: "youtube", name: "YouTube", color: "#c4473a", mark: "Yt" },
    { id: "messenger", name: "Messenger", color: "#2d6fbf", mark: "Ms" },
    { id: "zalo", name: "Zalo", color: "#1a6fe0", mark: "Za" },
    { id: "chrome", name: "Chrome", color: "#3d6ad4", mark: "Ch" },
    { id: "notion", name: "Notion", color: "#3c4340", mark: "No" },
    { id: "canvas", name: "Canvas", color: "#b4232c", mark: "Cv" },
    { id: "spotify", name: "Spotify", color: "#1f8a45", mark: "Sp" }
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
  }
};
