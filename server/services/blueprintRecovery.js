const STALE_CODE = 'STALE_RUN';
const STALE_MESSAGE = 'This Blueprint run stopped before it could finish. Please start a new generation.';

/**
 * Mark expired pending/processing Blueprints as failed using a compare-and-set update.
 * The lease value is included in the update filter so a concurrent heartbeat wins safely.
 */
export async function recoverStaleBlueprints({ BlueprintModel, now = new Date() } = {}) {
  if (!BlueprintModel || typeof BlueprintModel.find !== 'function' || typeof BlueprintModel.findOneAndUpdate !== 'function') {
    throw new TypeError('BlueprintModel.find and findOneAndUpdate are required');
  }
  const candidates = await BlueprintModel.find({
    status: { $in: ['pending', 'processing'] },
    leaseExpiresAt: { $lte: now },
  }).select('_id status leaseExpiresAt steps');

  let recovered = 0;
  let skipped = 0;
  for (const candidate of candidates) {
    const steps = (candidate.steps || []).map((step) => {
      if (step.status === 'processing') return { ...(step.toObject?.() ?? step), status: 'failed', errorCode: STALE_CODE, errorMessage: STALE_MESSAGE, completedAt: now };
      if (step.status === 'pending') return { ...(step.toObject?.() ?? step), status: 'skipped', errorCode: STALE_CODE, errorMessage: STALE_MESSAGE, completedAt: now };
      return step.toObject?.() ?? step;
    });
    const failedStep = (candidate.steps || []).find((step) => step.status === 'processing')?.agent ?? null;
    const updated = await BlueprintModel.findOneAndUpdate(
      { _id: candidate._id, status: candidate.status, leaseExpiresAt: candidate.leaseExpiresAt },
      {
        $set: {
          status: 'failed', steps, failedStep, errorCode: STALE_CODE, errorMessage: STALE_MESSAGE,
          completedAt: now, leaseExpiresAt: null,
        },
      },
      { new: true, runValidators: true },
    );
    if (updated) recovered += 1;
    else skipped += 1; // A heartbeat or another recovery changed this record after it was read.
  }
  return { examined: candidates.length, recovered, skipped };
}

export const STALE_BLUEPRINT_ERROR = Object.freeze({ code: STALE_CODE, message: STALE_MESSAGE });
