import type { DetailAdapter } from '../../core/types.ts';
import { jobText } from '../../core/text.ts';

interface Content {
  jobTitle?: string;
  jobDescriptionHeader?: string | null;
  jobDescription?: string | null;
  jobDescriptionFooter?: string | null;
}
interface Page {
  props?: { pageProps?: { dehydratedState?: { queries?: { state?: { data?: { jobPostingContent?: Content } } }[] } } };
}
/** Dayforce puts the job in the data its page starts with. */
export const dayforce: DetailAdapter = {
  id: 'dayforce',
  matches: (u) => u.hostname === 'jobs.dayforcehcm.com' && /\/jobs\/\d+/.test(u.pathname),
  async fetch(url, http) {
    const html = await http.text(url.href),
      data = /<script\b[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(html),
      page = data && (JSON.parse(data[1]!) as Page),
      job = page?.props?.pageProps?.dehydratedState?.queries
        ?.map((q) => q.state?.data?.jobPostingContent)
        .find((c) => c?.jobDescription);
    if (!job) throw new Error('Dayforce returned no description');
    return {
      title: job.jobTitle,
      description: jobText(
        [job.jobDescriptionHeader, job.jobDescription, job.jobDescriptionFooter].filter(Boolean).join('<p></p>'),
      ),
    };
  },
};
