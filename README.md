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

## Project Structure

- `server/` — Express.js API, `pdf-parse` extraction, RAG embeddings service, Gemini/OpenAI service, Mongoose models
- `client/` — React + Vite + Tailwind CSS UI

## Setup & Running Locally

### 1. Configure Backend Environment

Edit `server/.env`:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/ai_resume_analyzer
AI_PROVIDER=gemini
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.8-flash
OPENAI_API_KEY=your_openai_api_key_here
OPENAI_MODEL=gpt-4o-mini
```

*(You can also supply a session-only API key directly in the UI via **AI Settings** without editing `.env`.)*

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
