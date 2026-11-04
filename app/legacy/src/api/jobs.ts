import axios from './api';
import { Jobs } from '../../../../server/legacy/src/routes/jobs/jobsSchema.ts';
export * from '../../../../server/legacy/src/routes/jobs/jobsSchema.ts';


export const postJobs = (jobs: Jobs) => {
  return axios.post('/jobs', jobs);
};
