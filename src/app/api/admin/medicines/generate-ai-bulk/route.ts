export const dynamic = 'force-dynamic';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateJWT, authorizeRoles } from '../../../../../middleware/auth';
import {
  createBulkJob,
  getBulkJob,
  getAllBulkJobs,
  getActiveJob,
  stopBulkJob
} from '../../../../../lib/bulkAiJobManager';

/**
 * POST: Start a new bulk AI generation job in the background
 */
export async function POST(req: NextRequest) {
  try {
    const authResult = await authenticateJWT(req);
    if (authResult instanceof NextResponse) return authResult;

    const authCheck = authorizeRoles(authResult, 'Admin', 'Medico', 'Pharmacist', 'SuperAdmin', 'Leadership');
    if (authCheck instanceof NextResponse) return authCheck;

    const body = await req.json().catch(() => ({}));
    const { rows, fileName, fileHeaders } = body;

    if (!rows || !Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ success: false, message: 'Valid rows array is required to start bulk generation.' }, { status: 400 });
    }

    // Check if a job is already actively processing
    const currentActive = getActiveJob();
    if (currentActive) {
      return NextResponse.json({
        success: false,
        message: `Another job (${currentActive.fileName || currentActive.id}) is currently in progress (${currentActive.processedRows}/${currentActive.totalRows}). Please wait for it to finish or stop it first.`,
        activeJobId: currentActive.id
      }, { status: 409 });
    }

    const job = createBulkJob(fileName || 'bulk_medicines.xlsx', rows, fileHeaders || []);

    return NextResponse.json({
      success: true,
      message: 'Bulk AI generation started on the server in the background. You can safely close this tab or navigate away!',
      jobId: job.id,
      totalRows: job.totalRows
    }, { status: 202 });
  } catch (error: any) {
    console.error('[Bulk AI API Error]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * GET: Retrieve status of a specific job or get the active job
 */
export async function GET(req: NextRequest) {
  try {
    const authResult = await authenticateJWT(req);
    if (authResult instanceof NextResponse) return authResult;

    const authCheck = authorizeRoles(authResult, 'Admin', 'Medico', 'Pharmacist', 'SuperAdmin', 'Leadership');
    if (authCheck instanceof NextResponse) return authCheck;

    const { searchParams } = new URL(req.url);
    const jobId = searchParams.get('jobId');

    if (jobId) {
      const job = getBulkJob(jobId);
      if (!job) {
        return NextResponse.json({ success: false, message: 'Job not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, job }, { status: 200 });
    }

    // No jobId provided -> return active job (if running) and recent jobs list
    const activeJob = getActiveJob();
    const allJobs = getAllBulkJobs();

    return NextResponse.json({
      success: true,
      activeJob: activeJob || null,
      recentJobs: allJobs.slice(0, 5).map(j => ({
        id: j.id,
        fileName: j.fileName,
        totalRows: j.totalRows,
        processedRows: j.processedRows,
        successRows: j.successRows,
        errorRows: j.errorRows,
        status: j.status,
        startedAt: j.startedAt,
        completedAt: j.completedAt
      }))
    }, { status: 200 });
  } catch (error: any) {
    console.error('[Bulk AI Status Error]:', error);
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}

/**
 * DELETE: Stop/cancel an active background job
 */
export async function DELETE(req: NextRequest) {
  try {
    const authResult = await authenticateJWT(req);
    if (authResult instanceof NextResponse) return authResult;

    const authCheck = authorizeRoles(authResult, 'Admin', 'SuperAdmin');
    if (authCheck instanceof NextResponse) return authCheck;

    const { searchParams } = new URL(req.url);
    const jobId = searchParams.get('jobId');

    if (!jobId) {
      return NextResponse.json({ success: false, message: 'jobId is required' }, { status: 400 });
    }

    const stopped = stopBulkJob(jobId);
    if (!stopped) {
      return NextResponse.json({ success: false, message: 'Job not found or already finished.' }, { status: 400 });
    }

    return NextResponse.json({ success: true, message: 'Job stopped successfully.' }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
}
