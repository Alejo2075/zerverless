import Alert from "@cloudscape-design/components/alert";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Input from "@cloudscape-design/components/input";
import Select from "@cloudscape-design/components/select";
import type { SelectProps } from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { InvitationResponse, MemberResponse } from "@zerverless/contracts";
import { ApiError } from "@zerverless/sdk";
import { useState } from "react";

import { invitationsQueryOptions, membersQueryOptions, workspacesQueryOptions } from "../../../../../lib/queries";
import { identityClient } from "../../../../../lib/sdk";

export const Route = createFileRoute("/_authenticated/workspaces/$workspaceId/members/")({
  loader: ({ context, params }) => {
    void context.queryClient.ensureQueryData(membersQueryOptions(params.workspaceId));
    void context.queryClient.ensureQueryData(invitationsQueryOptions(params.workspaceId));
  },
  component: () => {
    const { workspaceId } = Route.useParams();
    return <MembersPage workspaceId={workspaceId} />;
  },
});

type WorkspaceRole = MemberResponse["role"];

/** Plain-language descriptions for a non-technical invitee choosing a role —
 * matches the four `WorkspaceRole` tiers exactly (packages/domain/src/membership.ts). */
const ROLE_OPTIONS: SelectProps.Option[] = [
  { value: "admin", label: "Admin", description: "Manages members and settings, can't remove the owner" },
  { value: "member", label: "Member (Developer)", description: "Can create and change things" },
  { value: "viewer", label: "Viewer (Read-only)", description: "Can only view architecture and compliance info" },
];

const ROLE_LABEL: Record<WorkspaceRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};

const ROLE_BADGE_COLOR: Record<WorkspaceRole, "red" | "blue" | "grey"> = {
  owner: "red",
  admin: "blue",
  member: "grey",
  viewer: "grey",
};

function MembersPage({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const { data: workspacesData } = useQuery(workspacesQueryOptions());
  const myRole = workspacesData?.workspaces.find((workspace) => workspace.id === workspaceId)?.role;
  const canManage = myRole === "owner" || myRole === "admin";

  const { data: membersData } = useQuery(membersQueryOptions(workspaceId));
  const members = membersData?.members ?? [];
  const { data: invitationsData } = useQuery(invitationsQueryOptions(workspaceId));
  const pendingInvitations = (invitationsData?.invitations ?? []).filter(
    (invitation) => invitation.status === "pending",
  );

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<SelectProps.Option>(ROLE_OPTIONS[1]!);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);

  const [selectedMembers, setSelectedMembers] = useState<MemberResponse[]>([]);
  const selectedMember = selectedMembers[0];
  const [changingRole, setChangingRole] = useState(false);
  const [removing, setRemoving] = useState(false);

  const [selectedInvitations, setSelectedInvitations] = useState<InvitationResponse[]>([]);
  const [revoking, setRevoking] = useState(false);

  async function handleInvite(): Promise<void> {
    setInviteError(null);
    setInviteMessage(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteError("Enter a valid email address.");
      return;
    }

    setInviting(true);
    try {
      const result = await identityClient.createInvitation(workspaceId, {
        email,
        role: role.value as WorkspaceRole,
      });
      setInviteMessage(
        result.membershipCreated
          ? `${email} already has an account and was added right away.`
          : `Invitation sent to ${email}.`,
      );
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: ["members", workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ["invitations", workspaceId] });
    } catch (error) {
      setInviteError(error instanceof ApiError ? error.message : "Couldn't send the invitation.");
    } finally {
      setInviting(false);
    }
  }

  async function handleRoleChange(newRole: WorkspaceRole): Promise<void> {
    if (!selectedMember) return;
    setChangingRole(true);
    try {
      await identityClient.updateMemberRole(workspaceId, selectedMember.userId, { role: newRole });
      await queryClient.invalidateQueries({ queryKey: ["members", workspaceId] });
      setSelectedMembers([]);
    } finally {
      setChangingRole(false);
    }
  }

  async function handleRemove(): Promise<void> {
    if (!selectedMember) return;
    setRemoving(true);
    try {
      await identityClient.removeMember(workspaceId, selectedMember.userId);
      await queryClient.invalidateQueries({ queryKey: ["members", workspaceId] });
      setSelectedMembers([]);
    } finally {
      setRemoving(false);
    }
  }

  async function handleRevoke(): Promise<void> {
    const invitation = selectedInvitations[0];
    if (!invitation) return;
    setRevoking(true);
    try {
      await identityClient.revokeInvitation(workspaceId, invitation.id);
      await queryClient.invalidateQueries({ queryKey: ["invitations", workspaceId] });
      setSelectedInvitations([]);
    } finally {
      setRevoking(false);
    }
  }

  const canModifySelectedMember = canManage && selectedMember && selectedMember.role !== "owner";

  return (
    <Box margin={{ vertical: "l" }} padding={{ horizontal: "l" }}>
      <SpaceBetween size="l">
        <Header
          description="Everyone with access to this workspace — individual developers, whole teams, or read-only reviewers."
          variant="h1"
        >
          Members
        </Header>

        {canManage && (
          <Container header={<Header variant="h2">Invite someone</Header>}>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleInvite();
              }}
            >
              <SpaceBetween size="m">
                {inviteError && <Alert type="error">{inviteError}</Alert>}
                {inviteMessage && <Alert type="success">{inviteMessage}</Alert>}
                <FormField label="Email">
                  <Input
                    onChange={(event) => setEmail(event.detail.value)}
                    placeholder="teammate@example.com"
                    type="email"
                    value={email}
                  />
                </FormField>
                <FormField
                  constraintText="They don't need an account yet — they'll be added automatically once they sign up with this email (and get an email link if this installation has a sender configured)."
                  label="Role"
                >
                  <Select
                    onChange={(event) => setRole(event.detail.selectedOption)}
                    options={ROLE_OPTIONS}
                    selectedOption={role}
                  />
                </FormField>
                <Button loading={inviting} variant="primary">
                  Send invitation
                </Button>
              </SpaceBetween>
            </form>
          </Container>
        )}

        <Table
          columnDefinitions={[
            {
              id: "email",
              header: "Email",
              cell: (item: MemberResponse) => item.displayName || item.email,
              isRowHeader: true,
            },
            {
              id: "role",
              header: "Role",
              cell: (item: MemberResponse) => (
                <Badge color={ROLE_BADGE_COLOR[item.role]}>{ROLE_LABEL[item.role]}</Badge>
              ),
            },
            {
              id: "joinedAt",
              header: "Joined",
              cell: (item: MemberResponse) => new Date(item.joinedAt).toLocaleDateString(),
            },
          ]}
          header={
            <Header
              actions={
                canManage && (
                  <SpaceBetween alignItems="center" direction="horizontal" size="xs">
                    <Select
                      disabled={!canModifySelectedMember || changingRole}
                      onChange={(event) =>
                        void handleRoleChange(event.detail.selectedOption.value as WorkspaceRole)
                      }
                      options={ROLE_OPTIONS}
                      placeholder="Change role"
                      selectedOption={
                        selectedMember
                          ? (ROLE_OPTIONS.find((option) => option.value === selectedMember.role) ?? null)
                          : null
                      }
                    />
                    <Button
                      disabled={!canModifySelectedMember}
                      loading={removing}
                      onClick={() => void handleRemove()}
                    >
                      Remove
                    </Button>
                  </SpaceBetween>
                )
              }
              counter={`(${members.length})`}
            >
              Current members
            </Header>
          }
          items={members}
          onSelectionChange={(event) => setSelectedMembers([...event.detail.selectedItems])}
          selectedItems={selectedMembers}
          selectionType={canManage ? "single" : undefined}
          trackBy="userId"
          variant="container"
        />

        {pendingInvitations.length > 0 && (
          <Table
            columnDefinitions={[
              { id: "email", header: "Email", cell: (item) => item.email, isRowHeader: true },
              {
                id: "role",
                header: "Role",
                cell: (item) => <Badge color={ROLE_BADGE_COLOR[item.role]}>{ROLE_LABEL[item.role]}</Badge>,
              },
              {
                id: "status",
                header: "Status",
                cell: () => <StatusIndicator type="pending">Waiting for sign-up</StatusIndicator>,
              },
              {
                id: "invitedAt",
                header: "Invited",
                cell: (item) => new Date(item.createdAt).toLocaleDateString(),
              },
              {
                id: "expiresAt",
                header: "Expires",
                cell: (item) => new Date(item.expiresAt).toLocaleDateString(),
              },
            ]}
            header={
              <Header
                actions={
                  canManage && (
                    <Button
                      disabled={selectedInvitations.length === 0}
                      loading={revoking}
                      onClick={() => void handleRevoke()}
                    >
                      Revoke
                    </Button>
                  )
                }
                counter={`(${pendingInvitations.length})`}
              >
                Pending invitations
              </Header>
            }
            items={pendingInvitations}
            onSelectionChange={(event) => setSelectedInvitations([...event.detail.selectedItems])}
            selectedItems={selectedInvitations}
            selectionType={canManage ? "single" : undefined}
            trackBy="id"
            variant="container"
          />
        )}
      </SpaceBetween>
    </Box>
  );
}
