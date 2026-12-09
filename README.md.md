# IELTS Studio — Academic Practice & Mock Exam Simulator

**Live Website:** [https://pushtikakadiya01.github.io/ILTES-STUDIO/](https://www.google.com/search?q=https://pushtikakadiya01.github.io/ILTES-STUDIO/)

**IELTS Studio** is an interactive, browser-based IELTS Academic preparation platform built for **Mobile, Mac, and Windows**. It simulates the real 4-module IELTS exam (**Listening, Reading, Writing, and Speaking**) with strict non-repeating question pools, official IELTS band score calculation, and phase-wise diagnostic feedback.

---

## Key Features

- **50 Unique Sets Per Phase (Zero Repeats):** 25 dedicated **Practice Sets** and 25 separate **Mock Exam Sets** for each module (Listening, Reading, Writing, Speaking). Completed sets are tracked per user so questions, passages, and visuals never repeat.
- **Official IELTS Band Calculation:**
  - Listening & Reading scaled to the official 40-question IELTS Academic band table.
  - Writing weighted as **Task 2 (2×) + Task 1 (1×)** across Task Achievement, Coherence & Cohesion, Lexical Resource, and Grammar.
  - Overall Band rounded using official IELTS rules (`.25 → .5`, `.75 → next whole band`).
- **Authentic Writing Task 1 Visuals:** Includes IELTS-style Floor Plan Maps, Coastal Redevelopment Maps, Industrial Process Diagrams, Engineering Cross-Sections, and Dual Charts.
- **Interactive Listening & Speaking:** Multi-speaker Web Speech API audio synthesis with speed control (`0.85x`, `1.0x`, `1.15x`), AI Examiner voice prompts, 1-minute cue card prep timer, and live microphone speech-to-text transcription.
- **Custom Auto-Submit Exam Timer:** Choose `30 min`, `1 hour`, `2 hours`, `2h 40m`, or any custom duration—when the timer ends, the exam auto-submits and generates your Band Report.
- **Personal Account & Analytics:** Register once, log in directly anytime, reset passwords via 6-digit Email OTP preview, and track your progress on a Doughnut/Polar Skill Distribution chart.

---

## How the Website Works (Step-by-Step)

### Step 1: Register or Log In
- Open the website and create an account with your **Name, Email, Target Band (6.5–8.5), and Password** (or use **Quick Guest Demo Login**).
- Your account, Target Band, and progress are saved automatically—next time you only need to log in directly. Forgot your password? Use **Forgot Password** to generate a 6-digit OTP.

### Step 2: Explore Your Dashboard
- View your **Practices Completed**, **Mock Exams Taken**, **Average Band Score**, and **Weakest Area** at a glance.
- Toggle the **Skill Distribution Chart** between **Doughnut** and **Polar** views, or click your **Profile** badge in the top-right to update your Target Band.

### Step 3: Choose Practice Mode or Full Mock Exam
- **Individual Phase Practice:** Click any module card (**Listening, Reading, Writing, Speaking**) to practice an unseen set at your own pace with instant answer checks, transcripts, and model structure tips.
- **Full Mock Exam:** Select a timer (`30 min`, `1 hour`, `2 hours`, `2h 40m`, or custom minutes) and click **Start Mock Exam** to complete all 4 phases in sequence.

### Step 4: Complete All 4 IELTS Phases
1. **Listening:** Play synthesized multi-speaker audio, adjust playback speed, and answer fill-in-the-blank & MCQ questions across Section 1 and Section 4.
2. **Reading:** Read academic passages in a split-pane view with an interactive **Text Highlighter**, True/False/Not Given, MCQ, and fill-in-the-blank questions.
3. **Writing:** Complete **Task 1 (150+ words)** using maps, process diagrams, or dual charts, and **Task 2 (250+ words)** with a live word counter.
4. **Speaking:** Hear the AI examiner read **Part 1, Part 2 (1-min prep cue card), and Part 3**, then record using your microphone or type your response.

### Step 5: View Your Official Band Report & Mistakes
- Click **Submit & Generate Band Report** (or let the timer auto-submit).
- Inspect your **Overall Band**, **CEFR Level**, **4-Module Radar Chart**, **Weakest Phase Alert**, and **Phase-Wise Mistakes** with explanations—or click **Print / Save PDF** to export your report.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Structure & UI** | HTML5, CSS3, Tailwind CSS (`3.4.17`), Lucide Icons |
| **Logic & Scoring** | Vanilla JavaScript (ES6+), Official IELTS Band Engine |
| **Charts & Visuals** | Chart.js (`4.4.1`), Custom Academic SVG Diagrams, Canvas Confetti |
| **Audio & Voice** | Browser Web Speech API (`SpeechSynthesis` & `SpeechRecognition`) |
| **Persistence** | Browser `localStorage` (Per-user history, auth & non-repeating sets) |

---

## Project Structure

```text
ILTES-STUDIO/
├── index.html      # Main application layout (Auth, Dashboard, 4 Phases, Report)
├── styles.css      # Pastel theme, responsive rules, splash & card animations
├── data.js         # 25 Practice + 25 Mock non-repeating sets per phase
├── app.js          # Auth, non-repeating engine, timer, audio/mic, band evaluator
└── README.md       # Project documentation
```
