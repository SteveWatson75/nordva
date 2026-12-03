import { campaignFixture } from '../evals/campaign-fixture.js';
import { rankCampaignCandidates } from '../src/domain/inventory/ranking.js';
import {
  generateOfflineCampaignDraft,
  verifyCampaignDraft,
} from '../src/mastra/agents/strategist.js';
import { assertOfflineEnvironment } from '../src/security/policy.js';

assertOfflineEnvironment(process.env);
const { snapshot, scope } = campaignFixture();
const opportunity = rankCampaignCandidates(snapshot).candidates.find(
  (item) =>
    item.marketId === scope.campaign.marketId &&
    scope.campaign.skuIds.includes(item.skuId),
);
if (!opportunity) throw new Error('Demo overstock opportunity is missing');

const proposal = await generateOfflineCampaignDraft(snapshot, scope);
const rejected = verifyCampaignDraft(snapshot, scope, {
  ...proposal,
  discountBps: 5000,
});
if (
  rejected.permitted ||
  !rejected.reasons.includes('commercial_option_not_permitted')
) {
  throw new Error('Demo commercial rejection did not match the expected rule');
}

console.log(
  JSON.stringify(
    {
      retailer: 'NORDVA',
      dataType: 'synthetic',
      opportunity: {
        skuId: opportunity.skuId,
        excessUnits: opportunity.excessInventoryUnits,
        evidence: opportunity.evidence,
      },
      rejectedProposal: {
        discountBps: 5000,
        policyMaximumBps: scope.commercialPolicy.maximumDiscountBps,
        reasons: rejected.reasons,
      },
      verifiedProposal: {
        name: proposal.name,
        discountBps: proposal.discountBps,
        audienceSegmentId: proposal.audienceSegmentId,
      },
    },
    null,
    2,
  ),
);
