import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import type { EmailFailure } from "@/lib/data/team";

// Invitations whose email could not be sent, remembered for this visit only so the list can
// point at the ones that still need "Resend". Nothing here is stored in the database.
type Undelivered = Record<string, EmailFailure>;
const key = (businessId: string) => ["invitation-email-not-sent", businessId] as const;

export function recordDelivery(client: QueryClient, businessId: string, invitationId: string, failure: EmailFailure | null) {
  client.setQueryData<Undelivered>(key(businessId), (current = {}) => {
    const next = { ...current };
    if (failure) next[invitationId] = failure;
    else delete next[invitationId];
    return next;
  });
}

export function useUndelivered(businessId: string): Undelivered {
  const client = useQueryClient();
  const queryKey = key(businessId);
  return useQuery({
    queryKey,
    queryFn: () => client.getQueryData<Undelivered>(queryKey) ?? {},
    staleTime: Infinity,
    gcTime: Infinity,
  }).data ?? {};
}
