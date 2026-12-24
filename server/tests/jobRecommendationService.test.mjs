import test from 'node:test';
import assert from 'node:assert/strict';
import { searchJSearchJobs } from '../src/services/jobRecommendationService.js';

test('searchJSearchJobs uses JSearch v2 and reads jobs from data.jobs', async (t) => {
  const previousApiKey = process.env.JSEARCH_API_KEY;
  process.env.JSEARCH_API_KEY = 'test-key';

  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    assert.equal(url.pathname, '/search-v2');
    assert.equal(url.searchParams.get('page'), '1');
    assert.equal(url.searchParams.has('num_pages'), false);
    assert.equal(options.headers['X-RapidAPI-Key'], 'test-key');
    return new Response(JSON.stringify({
      data: {
        jobs: [{
          job_id: 'jsearch-v2-job',
          job_title: 'Frontend Engineer',
          employer_name: 'Example Company',
          job_description: 'Build React applications.',
          job_required_experience: { required_experience_in_months: 36 },
        }],
        cursor: 'next-page',
      },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  try {
    const jobs = await searchJSearchJobs({
      jobTitle: 'Frontend Engineer',
      technicalSkills: ['React'],
      experienceLevel: 'Mid-level',
    }, {
      country: 'US',
      location: '',
      company: '',
      workplaceType: 'any',
      employmentType: 'any',
      salaryMin: null,
      salaryMax: null,
      salaryCurrency: 'USD',
    });

    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].id, 'jsearch-v2-job');
    assert.equal(jobs[0].title, 'Frontend Engineer');
  } finally {
    if (previousApiKey === undefined) {
      delete process.env.JSEARCH_API_KEY;
    } else {
      process.env.JSEARCH_API_KEY = previousApiKey;
    }
  }
});
