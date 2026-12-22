import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { FullPageStatus } from "@/components/common/full-page-status";
import { Notice } from "@/components/common/notice";
import { AuthLayout } from "@/components/layout/auth-layout";
import { Button } from "@/components/ui/button";
import { useSignOut } from "@/hooks/use-sign-out";
import { supabase } from "@/integrations/supabase/client";
import { setActiveBusinessId } from "@/lib/auth/active-business";
import { clearPendingInvitation, setPendingInvitation } from "@/lib/auth/pending-invitation";
import { roleLabels } from "@/lib/data/access";
import { acceptInvitation, getInvitationPreview } from "@/lib/data/repository";
import { invitationTokenSchema, type InvitationLinkState, type InvitationPreview } from "@/lib/data/team";

// Where an invitation link lands. It works signed out (the person is sent to sign in or
// create an account first) and never grants anything by itself: the server accepts only for
// the signed-in person whose confirmed email address the invitation was sent to.
export const Route = createFileRoute("/invite/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Team invitation — Tholen Contractor Hub" },
      { name: "description", content: "Accept an invitation to join a business on Tholen Contractor Hub." },
      { property: "og:title", content: "Team invitation — Tholen Contractor Hub" },
      { property: "og:description", content: "Accept an invitation to join a business on Tholen Contractor Hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  beforeLoad: async ({ params }) => {
    const token = invitationTokenSchema.safeParse(params.token);
    const { data } = await supabase.auth.getSession();
    const email = data.session?.user.email ?? null;
    if (token.success) setPendingInvitation(token.data);
    return { token: token.success ? token.data : null, signedInAs: email };
  },
  pendingComponent: () => <FullPageStatus />,
  component: InvitePage,
});

function refusal(preview: InvitationPreview, signedInAs: string): string {
  const business = preview.businessName || "this business";
  const messages: Record<Exclude<InvitationLinkState, "valid">, string> = {
    invalid: "This invitation link isn't valid. Check that you opened the whole link, or ask for a new invitation.",
    wrong_account: `This invitation was sent to a different email address than ${signedInAs}. Sign in with the address that received the invitation.`,
    used: "This invitation has already been used.",
    cancelled: "This invitation was cancelled. Ask the business for a new one.",
    expired: "This invitation has expired. Ask the business for a new one.",
    withdrawn: "This invitation is no longer valid. Ask the business for a new one.",
    already_member: `You're already a member of ${business}.`,
    membership_off: `Your access to ${business} has been turned off. Ask an owner or office manager to turn it back on.`,
  };
  return preview.state === "valid" ? "" : messages[preview.state];
}

function InvitePage() {
  const { token, signedInAs } = Route.useRouteContext();

  return (
    <AuthLayout>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">Team invitation</h1>
      {!token ? (
        <Problem message="This invitation link isn't valid. Check that you opened the whole link, or ask for a new invitation." />
      ) : !signedInAs ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            You've been invited to join a business on Tholen Contractor Hub. Sign in, or create an account, with the
            email address the invitation was sent to. You'll come back here to review and accept it.
          </p>
          <div className="mt-6 grid gap-3">
            <Button asChild>
              <Link to="/auth">Sign in</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/auth/register">Create an account</Link>
            </Button>
          </div>
        </>
      ) : (
        <SignedIn token={token} signedInAs={signedInAs} />
      )}
    </AuthLayout>
  );
}

function Problem({ message, switchAccount = false }: { message: string; switchAccount?: boolean }) {
  const signOut = useSignOut();
  return (
    <>
      <Notice tone="error" className="mt-5">
        {message}
      </Notice>
      <div className="mt-6 grid gap-3">
        {switchAccount ? <Button onClick={() => void signOut()}>Sign out and use another account</Button> : null}
        <Button asChild variant={switchAccount ? "outline" : "default"}>
          <Link to="/" onClick={clearPendingInvitation}>
            Continue to the app
          </Link>
        </Button>
      </div>
    </>
  );
}

function SignedIn({ token, signedInAs }: { token: string; signedInAs: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const preview = useQuery({
    queryKey: ["invitation", token, signedInAs],
    queryFn: () => getInvitationPreview(token),
    retry: false,
    staleTime: 0,
  });
  const state = preview.data?.state;

  // A settled invitation is forgotten; a wrong account keeps it for the next sign-in.
  useEffect(() => {
    if (state && state !== "valid" && state !== "wrong_account") clearPendingInvitation();
  }, [state]);

  if (preview.isPending) {
    return <p className="mt-4 text-sm text-muted-foreground">Checking your invitation…</p>;
  }
  if (preview.isError) {
    return (
      <>
        <Notice tone="error" className="mt-5">
          We couldn't check this invitation. Please try again.
        </Notice>
        <Button className="mt-6 w-full" onClick={() => void preview.refetch()}>
          Try again
        </Button>
      </>
    );
  }
  if (failure) return <Problem message={failure} />;
  if (preview.data.state !== "valid") {
    return <Problem message={refusal(preview.data, signedInAs)} switchAccount={preview.data.state === "wrong_account"} />;
  }

  const accept = async () => {
    if (pending) return;
    setPending(true);
    try {
      const result = await acceptInvitation(token);
      if (result.state !== "accepted") {
        clearPendingInvitation();
        setFailure(refusal({ ...preview.data, state: result.state }, signedInAs));
        return;
      }
      clearPendingInvitation();
      setActiveBusinessId(result.businessId);
      await queryClient.invalidateQueries();
      await navigate({ to: "/", replace: true });
    } catch (problem) {
      console.error(problem);
      setFailure("We couldn't accept this invitation. Open the link again to retry.");
    } finally {
      setPending(false);
    }
  };

  const role = preview.data.role ? roleLabels[preview.data.role] : "Team member";
  return (
    <>
      <p className="mt-1 text-sm text-muted-foreground">Review what you're joining, then accept.</p>
      <dl className="mt-6 space-y-3 rounded-md border border-border bg-card p-4 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Business</dt>
          <dd className="mt-0.5 break-words font-medium text-card-foreground">{preview.data.businessName}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Your role</dt>
          <dd className="mt-0.5 text-card-foreground">{role}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Invited email</dt>
          <dd className="mt-0.5 break-words text-card-foreground">{preview.data.email}</dd>
        </div>
      </dl>
      <div className="mt-6 grid gap-3">
        <Button onClick={() => void accept()} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {pending ? "Joining…" : "Accept invitation"}
        </Button>
        <Button asChild variant="outline">
          <Link to="/" onClick={clearPendingInvitation}>
            Not now
          </Link>
        </Button>
      </div>
    </>
  );
}
