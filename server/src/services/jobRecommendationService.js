const JSEARCH_URL = 'https://jsearch.p.rapidapi.com/search-v2';
const JSEARCH_HOST = 'jsearch.p.rapidapi.com';
const MAX_RESULTS = 20;

const EMPLOYMENT_TYPES = {
  fulltime: 'FULLTIME',
  parttime: 'PARTTIME',
  contract: 'CONTRACTOR',
  internship: 'INTERN',
};

const EMPLOYMENT_LABELS = {
  FULLTIME: 'Full-time',
  PARTTIME: 'Part-time',
  CONTRACTOR: 'Contract',
  INTERN: 'Internship',
  INTERNSHIP: 'Internship',
};

const EXPERIENCE_YEARS = {
  'Entry-level': [0, 2],
  'Mid-level': [1, 5],
  Senior: [4, 20],
  'Lead / Manager': [5, 30],
  Executive: [8, 40],
};

function safeText(value, maxLength = 200) {
  return String(value || '').trim().slice(0, maxLength);
}

function getWorkplaceType(job) {
  const description = String(job.job_description || '');
  if (/\bhybrid\b/i.test(description)) return 'hybrid';
  if (job.job_is_remote === true || String(job.job_is_remote).toLowerCase() === 'true') {
    return 'remote';
  }
  if (job.job_is_remote === false || String(job.job_is_remote).toLowerCase() === 'false') {
    return 'onsite';
  }
  if (/\bremote\b/i.test(description)) return 'remote';
  return 'unspecified';
}

function annualizeSalary(amount, period) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 0) return null;
  const normalizedPeriod = String(period || '').toUpperCase();
  const multiplier = {
    YEAR: 1,
    YEARLY: 1,
    ANNUAL: 1,
    MONTH: 12,
    MONTHLY: 12,
    WEEK: 52,
    WEEKLY: 52,
    BIWEEKLY: 26,
    DAY: 260,
    DAILY: 260,
    HOUR: 2080,
    HOURLY: 2080,
  }[normalizedPeriod];
  return multiplier ? value * multiplier : null;
}

function titleTokens(value) {
  return new Set(
    String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9+#.]+/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 1 && !['the', 'and', 'for', 'with'].includes(token))
  );
}

function experienceMatch(job, experienceLevel) {
  const expectedYears = EXPERIENCE_YEARS[experienceLevel];
  if (!expectedYears) return 50;

  const months = Number(job.job_required_experience?.required_experience_in_months);
  if (!Number.isFinite(months) || months < 0) return 50;

  const years = months / 12;
  const [minimum, maximum] = expectedYears;
  return years >= minimum && years <= maximum ? 100 : 20;
}

function normalizeSalary(job) {
  const parseAmount = (value) => (
    value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
      ? Number(value)
      : null
  );
  const min = parseAmount(job.job_min_salary);
  const max = parseAmount(job.job_max_salary);
  const period = safeText(job.job_salary_period, 30);
  return {
    min,
    max,
    currency: safeText(job.job_salary_currency, 8).toUpperCase(),
    period,
    annualMin: min === null ? null : annualizeSalary(min, period),
    annualMax: max === null ? null : annualizeSalary(max, period),
  };
}

function normalizeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
  } catch {
    return '';
  }
}

function salaryFits(jobSalary, filters) {
  if (filters.salaryMin === null && filters.salaryMax === null) return true;
  if (jobSalary.min === null && jobSalary.max === null) return true;
  if (jobSalary.annualMin === null && jobSalary.annualMax === null) return true;
  if (!jobSalary.currency) return true;
  if (jobSalary.currency && jobSalary.currency !== filters.salaryCurrency) return false;

  const low = jobSalary.annualMin ?? jobSalary.annualMax;
  const high = jobSalary.annualMax ?? jobSalary.annualMin;
  if (filters.salaryMin !== null && high < filters.salaryMin) return false;
  if (filters.salaryMax !== null && low > filters.salaryMax) return false;
  return true;
}

function normalizeJob(job, profile) {
  const title = safeText(job.job_title, 200);
  const company = safeText(job.employer_name, 160);
  const description = safeText(job.job_description, 12000);
  const requiredSkills = Array.isArray(job.job_required_skills)
    ? job.job_required_skills.map((skill) => safeText(skill, 80)).filter(Boolean)
    : [];
  const searchableText = `${title} ${description} ${requiredSkills.join(' ')}`.toLowerCase();
  const matchedSkills = profile.technicalSkills.filter((skill) =>
    searchableText.includes(skill.toLowerCase())
  );
  const profileTitleTokens = titleTokens(profile.jobTitle);
  const jobTitleTokens = titleTokens(title);
  const titleOverlap = [...profileTitleTokens].filter((token) => jobTitleTokens.has(token)).length;
  const titleScore = profileTitleTokens.size
    ? (titleOverlap / profileTitleTokens.size) * 35
    : 0;
  const skillScore = profile.technicalSkills.length
    ? (matchedSkills.length / profile.technicalSkills.length) * 50
    : 0;
  const experienceScore = (experienceMatch(job, profile.experienceLevel) / 100) * 15;
  const matchScore = Math.min(100, Math.round(titleScore + skillScore + experienceScore));
  const salary = normalizeSalary(job);
  const workplaceType = getWorkplaceType(job);
  const employmentCode = safeText(job.job_employment_type, 30)
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  const employmentType = EMPLOYMENT_LABELS[employmentCode] || safeText(job.job_employment_type, 40);
  const location = [
    safeText(job.job_city, 80),
    safeText(job.job_state, 80),
    safeText(job.job_country, 80),
  ].filter(Boolean).join(', ') || safeText(job.job_location, 200);

  return {
    id: safeText(job.job_id, 200) || `${company}-${title}-${location}`,
    title,
    company,
    location,
    workplaceType,
    employmentType,
    employmentCode,
    salary,
    postedAt: safeText(job.job_posted_at_datetime_utc, 50),
    applyUrl: normalizeUrl(job.job_apply_link),
    description: description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 500),
    matchedSkills,
    matchScore,
  };
}

export function rankJobRecommendations(jobs, profile, filters) {
  return jobs
    .map((rawJob) => normalizeJob(rawJob, profile))
    .filter((job) => {
      if (!job.title) return false;
      if (filters.company && !job.company.toLowerCase().includes(filters.company.toLowerCase())) {
        return false;
      }
      if (filters.workplaceType !== 'any' && job.workplaceType !== filters.workplaceType) {
        return false;
      }
      if (filters.employmentType !== 'any') {
        const wantedType = EMPLOYMENT_TYPES[filters.employmentType];
        if (wantedType && job.employmentCode !== wantedType) return false;
      }
      return salaryFits(job.salary, filters);
    })
    .sort((left, right) => right.matchScore - left.matchScore)
    .slice(0, MAX_RESULTS)
    .map((job) => {
      const { employmentCode: _employmentCode, ...result } = job;
      return result;
    });
}

export async function searchJSearchJobs(profile, filters) {
  const apiKey = process.env.JSEARCH_API_KEY?.trim();
  if (!apiKey) {
    const error = new Error('Job search is not configured. Add JSEARCH_API_KEY to server/.env.');
    error.statusCode = 503;
    throw error;
  }

  const searchTerms = [
    profile.jobTitle,
    profile.experienceLevel,
    ...profile.technicalSkills.slice(0, 6),
    filters.company,
    filters.location ? `in ${filters.location}` : '',
  ].filter(Boolean);
  const url = new URL(JSEARCH_URL);
  url.searchParams.set('query', searchTerms.join(' ').slice(0, 250));
  url.searchParams.set('page', '1');
  url.searchParams.set('country', filters.country.toLowerCase());
  url.searchParams.set('date_posted', 'all');
  if (filters.workplaceType === 'remote') url.searchParams.set('remote_jobs_only', 'true');
  if (filters.employmentType !== 'any' && EMPLOYMENT_TYPES[filters.employmentType]) {
    url.searchParams.set('employment_types', EMPLOYMENT_TYPES[filters.employmentType]);
  }

  let response;
  try {
    response = await fetch(url, {
      headers: {
        'X-RapidAPI-Key': apiKey,
        'X-RapidAPI-Host': JSEARCH_HOST,
      },
      signal: AbortSignal.timeout(15000),
    });
  } catch (cause) {
    const error = new Error(
      cause?.name === 'TimeoutError'
        ? 'The job search provider timed out. Please try again.'
        : 'Could not connect to the job search provider.'
    );
    error.statusCode = cause?.name === 'TimeoutError' ? 504 : 502;
    error.cause = cause;
    throw error;
  }

  if (!response.ok) {
    const error = new Error(
      response.status === 401 || response.status === 403
        ? 'JSearch rejected its API key. Check JSEARCH_API_KEY in server/.env.'
        : response.status === 429
          ? 'JSearch rate limit reached. Please try again later.'
          : response.status === 503
            ? 'JSearch is temporarily unavailable. Please try again later.'
            : response.status === 404
              ? 'JSearch search endpoint was not found. Check the provider API configuration.'
              : 'JSearch could not complete this job search.'
    );
    error.statusCode = [429, 503].includes(response.status) ? response.status : 502;
    throw error;
  }

  const payload = await response.json().catch(() => null);
  const jobs = Array.isArray(payload?.data?.jobs)
    ? payload.data.jobs
    : Array.isArray(payload?.data)
      ? payload.data
      : null;
  if (!jobs) {
    const error = new Error('JSearch returned an unexpected response.');
    error.statusCode = 502;
    throw error;
  }

  return rankJobRecommendations(jobs, profile, filters);
}
