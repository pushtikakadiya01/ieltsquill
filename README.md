# IELTS Studio — Practice & Full Mock Exam Web App

A clean, modern, zero-dependency IELTS Academic Practice & Full Mock Exam web application covering **Listening**, **Reading**, **Writing**, and **Speaking**, with automated Band Score calculation (0–9.0), weakest-phase detection, and phase-wise mistake analysis.

## Run Locally on Your PC

1. Unzip the downloaded folder (`ielts-practice-studio.zip`).
2. Double-click **`index.html`** to open it directly in **Google Chrome** or **Microsoft Edge** (recommended for Web Speech API audio & microphone speech-to-text).
   - *Optional local server*: Run `npx serve .` or `python3 -m http.server 8080` in this folder and visit `http://localhost:8080`.

## Deploy Live for Free (No Backend Required)

Because this project is 100% static HTML/CSS/JS, you can host it live for free in under 2 minutes:

1. **Netlify Drop (Easiest — Drag & Drop)**
   - Go to [app.netlify.com/drop](https://app.netlify.com/drop).
   - Drag and drop the unzipped `ielts-practice-studio` folder.
   - You immediately get a live `https://...netlify.app` URL!
2. **GitHub Pages (Free Custom Subdomain)**
   - Upload these files to a public GitHub repository.
   - Go to **Settings -> Pages -> Source: `main` branch (`/root`) -> Save**.
   - Your site goes live at `https://<username>.github.io/<repo-name>/`.
3. **Vercel / Cloudflare Pages**
   - Connect your GitHub repo or run `npx vercel --prod` inside the folder.
