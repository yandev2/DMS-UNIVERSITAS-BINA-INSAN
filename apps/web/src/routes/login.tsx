import { createFileRoute } from '@tanstack/react-router';
import { publicLandingQueryOptions } from '@/features/posts/api';
import { LoginForm } from '@/features/auth/components/login-form';

export const Route = createFileRoute('/login')({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(publicLandingQueryOptions()).catch(() => undefined);
  },
  component: LoginForm,
});
