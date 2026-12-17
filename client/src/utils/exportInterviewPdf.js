import { jsPDF } from 'jspdf';

export function exportInterviewToPdf(session) {
  if (!session || !Array.isArray(session.questions)) return;

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 50;

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - 44) {
      doc.addPage();
      y = 48;
    }
  };

  const addWrapped = (text, fontSize = 10, style = 'normal', color = [30, 41, 59], gap = 6) => {
    if (!text) return;
    doc.setFont('helvetica', style);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(String(text), maxWidth);
    const lineHeight = fontSize * 1.38;
    ensureSpace(lines.length * lineHeight + gap);
    doc.text(lines, margin, y);
    y += lines.length * lineHeight + gap;
  };

  addWrapped('AI Interview Preparation Guide', 18, 'bold', [67, 56, 202], 4);
  addWrapped(
    `Role: ${session.jobRole}  |  Difficulty: ${session.difficulty}  |  Questions: ${session.questions.length}`,
    10,
    'normal',
    [100, 116, 139],
    10
  );

  if (session.resumeProfile?.candidateSummary) {
    addWrapped('Candidate Summary', 12, 'bold', [15, 23, 42], 3);
    addWrapped(session.resumeProfile.candidateSummary, 10, 'normal', [51, 65, 85], 10);
  }

  if (session.resumeProfile?.detectedSkills?.length) {
    addWrapped('Detected Skills', 12, 'bold', [15, 23, 42], 3);
    addWrapped(session.resumeProfile.detectedSkills.join(', '), 9.5, 'normal', [51, 65, 85], 14);
  }

  session.questions.forEach((q, idx) => {
    ensureSpace(80);
    addWrapped(
      `Q${idx + 1}. [${q.category} • ${q.difficulty}] ${q.question}`,
      11.5,
      'bold',
      [15, 23, 42],
      4
    );

    if (q.groundedIn) {
      addWrapped(`Grounded in: ${q.groundedIn}`, 9, 'italic', [100, 116, 139], 4);
    }

    if (q.expectedAnswerPoints?.length) {
      addWrapped('Expected Answer Points:', 9.5, 'bold', [51, 65, 85], 2);
      q.expectedAnswerPoints.forEach((pt) => {
        addWrapped(`• ${pt}`, 9.5, 'normal', [51, 65, 85], 2);
      });
    }

    if (q.hint) {
      addWrapped(`Hint: ${q.hint}`, 9.5, 'normal', [180, 83, 9], 3);
    }

    if (q.followUpQuestion) {
      addWrapped(`Follow-up: ${q.followUpQuestion}`, 9.5, 'italic', [67, 56, 202], 10);
    } else {
      y += 8;
    }
  });

  const safeRole = (session.jobRole || 'interview').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  doc.save(`${safeRole}-interview-questions.pdf`);
}
