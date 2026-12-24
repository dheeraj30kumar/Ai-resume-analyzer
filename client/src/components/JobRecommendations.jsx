import { useState } from 'react';
import {
  Building2,
  CircleDollarSign,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { fetchJobRecommendations } from '../api/jobApi';

const EXPERIENCE_OPTIONS = [
  'Entry-level',
  'Mid-level',
  'Senior',
  'Lead / Manager',
  'Executive',
];

const COUNTRIES = [
  ['US', 'United States'],
  ['CA', 'Canada'],
  ['GB', 'United Kingdom'],
  ['IN', 'India'],
  ['AU', 'Australia'],
  ['DE', 'Germany'],
  ['FR', 'France'],
  ['NL', 'Netherlands'],
  ['SG', 'Singapore'],
  ['NZ', 'New Zealand'],
  ['IE', 'Ireland'],
  ['ES', 'Spain'],
  ['IT', 'Italy'],
  ['BR', 'Brazil'],
  ['JP', 'Japan'],
  ['CH', 'Switzerland'],
  ['SE', 'Sweden'],
  ['AE', 'United Arab Emirates'],
];

const EMPLOYMENT_OPTIONS = [
  ['any', 'Any type'],
  ['fulltime', 'Full-time'],
  ['parttime', 'Part-time'],
  ['contract', 'Contract'],
  ['internship', 'Internship'],
];

function formatSalary(salary) {
  if (salary.min === null && salary.max === null) return 'Salary not listed';
  const format = (amount) => {
    if (!salary.currency) return Number(amount).toLocaleString();
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: salary.currency,
        maximumFractionDigits: 0,
      }).format(amount);
    } catch {
      return `${salary.currency} ${Number(amount).toLocaleString()}`.trim();
    }
  };
  const range = salary.min !== null && salary.max !== null
    ? `${format(salary.min)}–${format(salary.max)}`
    : salary.min !== null
      ? `From ${format(salary.min)}`
      : `Up to ${format(salary.max)}`;
  const currencyNote = salary.currency ? '' : ' (currency not listed)';
  return `${range}${salary.period ? ` / ${salary.period.toLowerCase()}` : ''}${currencyNote}`;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

function InputField({ label, value, onChange, placeholder, type = 'text', min, step }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        min={min}
        step={step}
        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[var(--accent-500)] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      />
    </label>
  );
}

function SelectField({ label, value, onChange, children }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[var(--accent-500)] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      >
        {children}
      </select>
    </label>
  );
}

export function JobRecommendations({ settings }) {
  const [file, setFile] = useState(null);
  const [profile, setProfile] = useState(null);
  const [jobTitle, setJobTitle] = useState('');
  const [technicalSkills, setTechnicalSkills] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('auto');
  const [location, setLocation] = useState('');
  const [country, setCountry] = useState('US');
  const [workplaceType, setWorkplaceType] = useState('any');
  const [employmentType, setEmploymentType] = useState('any');
  const [company, setCompany] = useState('');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [salaryCurrency, setSalaryCurrency] = useState('USD');
  const [jobs, setJobs] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const chooseResume = (selectedFile) => {
    if (!selectedFile) return;
    if (!/\.(pdf|docx)$/i.test(selectedFile.name)) {
      setError('Choose a PDF or DOCX resume.');
      return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) {
      setError('Resume files must be 10 MB or smaller.');
      return;
    }
    setFile(selectedFile);
    setProfile(null);
    setJobTitle('');
    setTechnicalSkills('');
    setExperienceLevel('auto');
    setJobs([]);
    setHasSearched(false);
    setError('');
  };

  const searchJobs = async (event) => {
    event.preventDefault();
    if (!profile && !file) {
      setError('Upload your resume to create a job-search profile.');
      return;
    }

    const currentProfile = profile
      ? {
          ...profile,
          jobTitle: jobTitle.trim() || profile.jobTitle,
          technicalSkills: technicalSkills
            .split(',')
            .map((skill) => skill.trim())
            .filter(Boolean),
          experienceLevel: experienceLevel === 'auto'
            ? profile.experienceLevel
            : experienceLevel,
        }
      : null;
    const profileOverrides = {
      jobTitle: jobTitle.trim(),
      technicalSkills: technicalSkills
        .split(',')
        .map((skill) => skill.trim())
        .filter(Boolean),
      experienceLevel: experienceLevel === 'auto' ? '' : experienceLevel,
    };

    setError('');
    setLoading(true);
    try {
      const result = await fetchJobRecommendations({
        file: currentProfile ? null : file,
        profile: currentProfile,
        profileOverrides: currentProfile ? null : profileOverrides,
        filters: {
          location,
          country,
          workplaceType,
          employmentType,
          company,
          salaryMin,
          salaryMax,
          salaryCurrency,
        },
        settings,
      });
      setProfile(result.profile);
      setJobTitle(result.profile.jobTitle);
      setTechnicalSkills(result.profile.technicalSkills.join(', '));
      setExperienceLevel(result.profile.experienceLevel);
      setJobs(result.jobs || []);
      setHasSearched(true);
    } catch (requestError) {
      setError(requestError.message || 'Could not find job recommendations.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-5 shadow-xs sm:p-7 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950">
        <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
          Resume-powered search
        </p>
        <h2 className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
          Job Recommendations
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Upload a resume to find current openings ranked by your role, technical skills, experience,
          location, workplace preference, salary, company, and employment type.
        </p>
      </section>

      <form onSubmit={searchJobs} className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Resume profile</h3>
              <p className="mt-1 text-xs text-slate-500">The AI extracts a starting role, skills, and experience level. You can edit them.</p>
            </div>
            {file && (
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setProfile(null);
                  setJobTitle('');
                  setTechnicalSkills('');
                  setExperienceLevel('auto');
                  setJobs([]);
                  setHasSearched(false);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" />
                Remove resume
              </button>
            )}
          </div>
          <label className="mt-4 flex min-h-28 cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center transition hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-800">
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(event) => chooseResume(event.target.files?.[0])}
              className="sr-only"
            />
            {file ? (
              <>
                <FileText className="h-6 w-6 shrink-0 text-emerald-600" />
                <span className="min-w-0 text-left">
                  <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{file.name}</span>
                  <span className="text-xs text-slate-500">Click to replace · PDF or DOCX, up to 10 MB</span>
                </span>
              </>
            ) : (
              <>
                <UploadCloud className="h-6 w-6 text-indigo-600" />
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Choose a PDF or DOCX resume (up to 10 MB)</span>
              </>
            )}
          </label>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Resume text is processed by your configured AI provider. Only your extracted job profile and search filters are sent to JSearch.
          </p>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <InputField
              label="Target job title"
              value={jobTitle}
              onChange={setJobTitle}
              placeholder="Extract from resume"
            />
            <InputField
              label="Technical skills (comma separated)"
              value={technicalSkills}
              onChange={setTechnicalSkills}
              placeholder="Extract from resume"
            />
            <SelectField label="Experience level" value={experienceLevel} onChange={setExperienceLevel}>
              <option value="auto">Infer from resume</option>
              {EXPERIENCE_OPTIONS.map((level) => <option key={level} value={level}>{level}</option>)}
            </SelectField>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Search preferences</h3>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <InputField label="Preferred location" value={location} onChange={setLocation} placeholder="e.g. Toronto" />
            <SelectField label="Country" value={country} onChange={setCountry}>
              {COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </SelectField>
            <SelectField label="Work arrangement" value={workplaceType} onChange={setWorkplaceType}>
              <option value="any">Any arrangement</option>
              <option value="remote">Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site</option>
            </SelectField>
            <SelectField label="Employment type" value={employmentType} onChange={setEmploymentType}>
              {EMPLOYMENT_OPTIONS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </SelectField>
            <InputField label="Company" value={company} onChange={setCompany} placeholder="Any company" />
            <SelectField label="Salary currency" value={salaryCurrency} onChange={setSalaryCurrency}>
              {['USD', 'CAD', 'GBP', 'INR', 'AUD', 'EUR', 'SGD', 'NZD'].map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </SelectField>
            <InputField
              label="Minimum annual salary"
              type="number"
              min="0"
              step="1000"
              value={salaryMin}
              onChange={setSalaryMin}
              placeholder="Optional"
            />
            <InputField
              label="Maximum annual salary"
              type="number"
              min="0"
              step="1000"
              value={salaryMax}
              onChange={setSalaryMax}
              placeholder="Optional"
            />
          </div>
          <button
            type="submit"
            disabled={loading || (!file && !profile)}
            className="accent-bg mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Finding relevant jobs…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Find matching jobs
              </>
            )}
          </button>
        </section>
      </form>

      {hasSearched && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Recommended openings
            </h3>
            <span className="text-xs text-slate-500">{jobs.length} matches from JSearch</span>
          </div>
          {jobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              No jobs matched these filters. Try broadening the location, salary, or workplace preferences.
            </div>
          ) : jobs.map((job) => (
            <article key={job.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">{job.title}</h4>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
                    <Building2 className="h-3.5 w-3.5 shrink-0" />
                    {job.company || 'Company not listed'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    {job.location && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        <MapPin className="h-3 w-3" />{job.location}
                      </span>
                    )}
                    <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {job.workplaceType === 'unspecified' ? 'Workplace not listed' : job.workplaceType}
                    </span>
                    {job.employmentType && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {job.employmentType}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      <CircleDollarSign className="h-3 w-3" />{formatSalary(job.salary)}
                    </span>
                    {job.postedAt && <span className="py-1 text-slate-500">Posted {formatDate(job.postedAt)}</span>}
                  </div>
                  {job.description && (
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{job.description}</p>
                  )}
                  {job.matchedSkills.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {job.matchedSkills.slice(0, 8).map((skill) => (
                        <span key={skill} className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    {job.matchScore}% match
                  </span>
                  {job.applyUrl && (
                    <a
                      href={job.applyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="accent-bg inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white"
                    >
                      Apply <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
          <p className="text-[11px] leading-relaxed text-slate-500">
            Job availability and salary details are provided by JSearch and may change. Always confirm details on the employer's application page.
          </p>
        </section>
      )}
    </div>
  );
}
