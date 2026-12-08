import { createFileRoute } from '@tanstack/react-router';
import { PublicAssessorEvidencePage } from '@/features/borang/components/public-assessor-evidence-page';

export const Route = createFileRoute('/bukti-borang/$uuid')({
  component: PublicAssessorEvidenceRoute,
});

function PublicAssessorEvidenceRoute() {
  const { uuid } = Route.useParams();
  return <PublicAssessorEvidencePage uuid={uuid} />;
}
