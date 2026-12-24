# ResumeIQ — AI Resume & ATS Analyzer

Full-stack AI Resume Analyzer built with React, Tailwind CSS, Node.js, Express, MongoDB, PDF text extraction (`pdf-parse`), LLM evaluation (Google Gemini / OpenAI), and RAG semantic chunk matching.

## Implemented Features

1. **PDF Resume Upload**: Drag-and-drop or browse PDF upload (up to 10 MB) with file validation.
2. **PDF Text Extraction**: Extracts normalized resume text, page count, and word count using `pdf-parse`, with an interactive extracted-text preview.
3. **LLM Analysis (Gemini & OpenAI)**: Sends extracted resume text + job description + RAG evidence to Gemini (`@google/genai`) or OpenAI (`openai`).
4. **Skill Identification**: Categorizes Technical Skills, Tools & Platforms, and Non-Technical / Soft Skills.
5. **ATS-Style Evaluation**: Computes an overall ATS score plus sub-scores (Formatting, Keyword Optimization, Quantified Impact, Experience Relevance), section completeness checklist, strengths, and red flags.
6. **Job Description Comparison & Missing Skills**: Computes JD match percentage, matched skills, prioritized missing skills (`high`, `medium`, `low`) with reasoning, and experience gap analysis.
7. **Actionable Improvement Suggestions**: Generates prioritized recommendations with concrete example rewrites and one-click copy.
8. **MongoDB History**: Saves full analysis reports to MongoDB with searchable history, detail loading, and deletion.
9. **RAG & Embeddings**: Chunks the resume, extracts JD requirement clauses, generates embeddings (`gemini-embedding-001` / `text-embedding-3-small`, with automatic local TF-IDF cosine fallback), and grounds LLM evaluation in retrieved resume chunks.
10. **Accounts & Data Isolation**: Email-verified registration with expiring one-time codes, secure login/logout, password recovery, account profiles/deletion, and allowlisted administrator permissions. Resume analyses and interview sessions are scoped to their owner.
11. **Admin-only Interview History**: Administrators can review saved interview sessions across users; regular users cannot browse past interview sessions.
12. **AI Voice Interview**: A separate app mode that generates ten mixed technical, HR, project, and behavioral questions from a PDF/DOCX resume. Explicit consent, camera, and microphone are required; candidates answer by speaking, with a 90-second limit per question and one combined evaluation after the interview. Scores and feedback are saved for administrator review, while candidates see their immediate results. Recordings are compressed to 320x240 and stored at up to 20 MB in MongoDB GridFS for 30 days. Oversized legacy recordings are re-encoded to the same size target the next time an administrator views them. Expired recordings are removed from GridFS by the server's cleanup job. FFmpeg is installed in Docker for compression; local server development requires FFmpeg on `PATH` or an `FFMPEG_PATH` override.
13. **Resume-based Job Recommendations**: Upload a PDF or DOCX resume, extract a job title, technical skills, and experience level, then rank JSearch listings using those profile details plus location, workplace mode, salary, company, and employment-type preferences. Configure a RapidAPI JSearch key as `JSEARCH_API_KEY`; raw resume text is not sent to JSearch.

## Project Structure

- `server/` — Express.js API, `pdf-parse` extraction, RAG embeddings service, Gemini/OpenAI service, Mongoose models
- `client/` — React + Vite + Tailwind CSS UI

## Setup & Running Locally

### 1. Configure Backend Environment

Copy `server/.env.example` to `server/.env`, then replace the placeholders:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/ai_resume_analyzer
AI_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.8-flash
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4o-mini
JWT_SECRET=replace_with_a_random_secret_at_least_32_characters
ADMIN_EMAILS=admin@example.com
APP_URL=http://localhost:5173
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_smtp_username
SMTP_PASS=your_smtp_password
SMTP_FROM=ResumeIQ <no-reply@example.com>
# Optional comma-separated allowed origins for a separately hosted frontend:
# CLIENT_ORIGIN=https://resumeiq.example.com
```

*(You can also supply a session-only API key directly in the UI via **AI Settings** without editing `.env`.)*

Generate a unique JWT secret locally; do not commit real credentials. Registration uses a 6-digit email verification code that expires after 10 minutes and allows up to five attempts; password recovery continues to use a single-use email link. These email flows require working SMTP settings. Only verified addresses listed in `ADMIN_EMAILS` receive administrator access. On the first allowlisted administrator's verification, legacy records without an owner are assigned to that account; all new resume analyses and interview sessions are assigned to the authenticated user. For local Vite development, `APP_URL` must match the browser origin exactly: use `http://localhost:5173` by default or `http://localhost:5174` if Vite starts on 5174. Docker Compose defaults `APP_URL` to `http://localhost:8080` and allows both the Vite origin (`http://localhost:5173`) and Compose frontend (`http://localhost:8080`). Set `APP_URL` in the shell or repository-root `.env` for a custom frontend URL, and set `CLIENT_ORIGIN` to override the allowed frontend origins. Production deployments outside localhost must use HTTPS.

### Administrator access

Add one or more verified administrator email addresses to `ADMIN_EMAILS` as a comma-separated list. On the sign-in screen, choose **Admin login** and use an allowlisted email and its password; the server verifies admin access before creating a session. After login, the **Admin** view shows searchable, paginated resume analyses and interview sessions across users. Selecting an analysis opens its full report and extracted resume text; selecting an interview opens its questions, AI voice score and feedback, and, when available, the private recording. This view is read-only; normal users see only their own resume-analysis history, while interview history, voice scores, and interview recordings are administrator-only.

After updating `server/.env`, rebuild and restart the backend with `docker compose up -d --build backend`. For local development, stop and restart `npm run dev` in `server` so the authentication routes and environment settings are loaded.

### 2. Ensure MongoDB is Running

Start your local MongoDB server (e.g., Windows service `MongoDB` or `mongod`) or point `MONGODB_URI` to MongoDB Atlas.

### 3. Run Backend & Frontend

In terminal 1 (Backend):
```bash
cd server
npm run dev
```

In terminal 2 (Frontend):
```bash
cd client
npm run dev
```

Open `http://localhost:5173` in your browser.

### Running with Docker Compose

From the repository root, run:

```bash
docker compose up --build
```

Compose starts MongoDB with a persistent Docker volume and waits for it to be
healthy before starting the backend. The backend connects to the Compose
MongoDB service regardless of the `MONGODB_URI` in `server/.env`. To use MongoDB
Atlas instead, run the backend outside Compose or update the Compose
`MONGODB_URI` to your Atlas connection string.
