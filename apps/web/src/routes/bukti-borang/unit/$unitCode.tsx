import { createFileRoute } from '@tanstack/react-router';
import { PublicAssessorUnitPage } from '@/features/borang/components/public-assessor-unit-page';

export const Route = createFileRoute('/bukti-borang/unit/$unitCode')({
  component: PublicAssessorUnitRoute,
});

function PublicAssessorUnitRoute() {
  const { unitCode } = Route.useParams();
  return <PublicAssessorUnitPage unitCode={unitCode} />;
}
