import { ExtractedRecordModel } from '../models/ExtractedRecord';
import { ProjectModel } from '../models/Project';
import { ScrapingJobModel } from '../models/ScrapingJob';
import { ScrapingTaskModel } from '../models/ScrapingTask';
import { listProjects } from './projectService';

export async function getDashboardOverview() {
  const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  const [
    totalProjects,
    totalUrlsSubmitted,
    successfullyProcessedUrls,
    failedUrls,
    totalRecordsExtracted,
    activeScrapingJobs,
    jobDistributionRaw,
    extractionTrendsRaw,
    recentJobs,
    projectsWithStats,
  ] = await Promise.all([
    ProjectModel.countDocuments(),
    ScrapingTaskModel.countDocuments(),
    ScrapingTaskModel.countDocuments({ status: 'COMPLETED' }),
    ScrapingTaskModel.countDocuments({ status: 'FAILED' }),
    ExtractedRecordModel.countDocuments(),
    ScrapingJobModel.countDocuments({ status: { $in: ['queued', 'running', 'paused'] } }),
    ScrapingJobModel.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    ExtractedRecordModel.aggregate([
      { $match: { extractedAt: { $gte: fourteenDaysAgo } } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$extractedAt' },
          },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    ScrapingJobModel.find()
      .populate('projectId', 'name targetUrl adapterName')
      .populate('websiteId', 'hostname approvalStatus')
      .sort({ updatedAt: -1 })
      .limit(8)
      .lean(),
    listProjects(),
  ]);

  const jobStatusDistribution = jobDistributionRaw.map((entry) => ({
    status: String(entry._id),
    count: entry.count as number,
  }));

  const extractionTrends = extractionTrendsRaw.map((entry) => ({
    date: String(entry._id),
    records: entry.count as number,
  }));

  return {
    metrics: {
      totalProjects,
      totalUrlsSubmitted,
      successfullyProcessedUrls,
      failedUrls,
      totalRecordsExtracted,
      activeScrapingJobs,
    },
    jobStatusDistribution,
    extractionTrends,
    recentActivity: recentJobs,
    recentProjects: projectsWithStats.slice(0, 5),
  };
}
