import mongoose from 'mongoose';
import { EngineType, ExtractionField } from '@scraping-studio/shared';
import { ExtractedRecordModel } from '../models/ExtractedRecord';
import { ProjectModel } from '../models/Project';
import { ScrapingJobModel } from '../models/ScrapingJob';
import { ScrapingTaskModel } from '../models/ScrapingTask';
import { NotFoundError } from '../utils/errors';
import { inspectAndSyncWebsite } from './complianceService';

export async function createProject(
  userId: string,
  input: {
    name: string;
    description?: string;
    targetUrl: string;
    adapterName?: string;
    enginePreference?: EngineType;
    extractionFields?: ExtractionField[];
    aiExtractionEnabled?: boolean;
  },
) {
  const { website } = await inspectAndSyncWebsite(input.targetUrl);

  const defaultAdapter =
    input.adapterName ??
    (website.adapterCategory === 'inspection_only'
      ? 'InspectionOnlyAdapter'
      : website.adapterCategory === 'movie_catalogue'
        ? 'MovieCatalogueAdapter'
        : 'GenericWebsiteAdapter');

  const project = await ProjectModel.create({
    name: input.name,
    description: input.description ?? '',
    ownerId: userId,
    websiteId: website._id,
    targetUrl: input.targetUrl,
    adapterName: defaultAdapter,
    enginePreference: input.enginePreference ?? 'auto',
    extractionFields: input.extractionFields ?? [],
    aiExtractionEnabled: input.aiExtractionEnabled ?? false,
    status: 'active',
  });

  return ProjectModel.findById(project._id).populate('websiteId').lean();
}

export async function listProjects() {
  const projects = await ProjectModel.find()
    .populate('websiteId')
    .sort({ createdAt: -1 })
    .lean();

  const projectIds = projects.map((p) => p._id);

  const [taskStats, recordStats, jobStats] = await Promise.all([
    ScrapingTaskModel.aggregate([
      { $match: { projectId: { $in: projectIds } } },
      {
        $group: {
          _id: { projectId: '$projectId', status: '$status' },
          count: { $sum: 1 },
        },
      },
    ]),
    ExtractedRecordModel.aggregate([
      { $match: { projectId: { $in: projectIds } } },
      { $group: { _id: '$projectId', count: { $sum: 1 } } },
    ]),
    ScrapingJobModel.aggregate([
      { $match: { projectId: { $in: projectIds } } },
      { $group: { _id: '$projectId', count: { $sum: 1 } } },
    ]),
  ]);

  const recordMap = new Map(recordStats.map((r) => [String(r._id), r.count as number]));
  const jobMap = new Map(jobStats.map((j) => [String(j._id), j.count as number]));

  return projects.map((project) => {
    const pid = String(project._id);
    const statuses = taskStats.filter((t) => String(t._id.projectId) === pid);
    const totalUrls = statuses.reduce((acc, s) => acc + (s.count as number), 0);
    const completedUrls =
      statuses.find((s) => s._id.status === 'COMPLETED')?.count ?? 0;
    const failedUrls = statuses.find((s) => s._id.status === 'FAILED')?.count ?? 0;

    return {
      ...project,
      stats: {
        totalUrls,
        completedUrls,
        failedUrls,
        extractedRecords: recordMap.get(pid) ?? 0,
        totalJobs: jobMap.get(pid) ?? 0,
      },
    };
  });
}

export async function getProjectById(projectId: string) {
  if (!mongoose.isValidObjectId(projectId)) {
    throw new NotFoundError('Invalid project identifier');
  }
  const project = await ProjectModel.findById(projectId).populate('websiteId').lean();
  if (!project) {
    throw new NotFoundError('Project not found');
  }

  const [totalUrls, completedUrls, failedUrls, extractedRecords] = await Promise.all([
    ScrapingTaskModel.countDocuments({ projectId }),
    ScrapingTaskModel.countDocuments({ projectId, status: 'COMPLETED' }),
    ScrapingTaskModel.countDocuments({ projectId, status: 'FAILED' }),
    ExtractedRecordModel.countDocuments({ projectId }),
  ]);

  return {
    ...project,
    stats: {
      totalUrls,
      completedUrls,
      failedUrls,
      extractedRecords,
    },
  };
}

export async function updateProject(
  projectId: string,
  updates: {
    name?: string;
    description?: string;
    adapterName?: string;
    enginePreference?: EngineType;
    extractionFields?: ExtractionField[];
    aiExtractionEnabled?: boolean;
    status?: 'draft' | 'active' | 'archived';
  },
) {
  const project = await ProjectModel.findByIdAndUpdate(
    projectId,
    { $set: updates },
    { new: true, runValidators: true },
  )
    .populate('websiteId')
    .lean();

  if (!project) {
    throw new NotFoundError('Project not found');
  }
  return project;
}

export async function deleteProject(projectId: string) {
  const project = await ProjectModel.findById(projectId);
  if (!project) {
    throw new NotFoundError('Project not found');
  }

  await Promise.all([
    ScrapingTaskModel.deleteMany({ projectId }),
    ScrapingJobModel.deleteMany({ projectId }),
    ExtractedRecordModel.deleteMany({ projectId }),
    ProjectModel.deleteOne({ _id: projectId }),
  ]);

  return { deleted: true, projectId };
}
