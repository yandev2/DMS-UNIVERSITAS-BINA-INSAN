import { createFileRoute } from '@tanstack/react-router';
import { PublicVerifyPage } from '@/features/documents/components/public-verify-page';

export const Route = createFileRoute('/verify/$uuid')({
  component: PublicVerifyRoute,
});

function PublicVerifyRoute() {
  const { uuid } = Route.useParams();
  return <PublicVerifyPage uuid={uuid} />;
}
