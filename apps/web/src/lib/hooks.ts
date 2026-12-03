/**
 * React Query hooks for the Gym Management API.
 *
 * Query keys are namespaced so mutations can invalidate exactly the queries
 * that go stale.
 */

'use client';

import { useState } from 'react';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type MutateOptions,
  type UseMutationOptions,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { authApi } from './auth-api';
import { assertTenantContext, getTenantCacheKey, SessionChangedError } from './api';
import { branchesApi, organizationsApi, tenantSettingsApi } from './tenancy-api';
import { membersApi } from './members-api';
import { membershipPlansApi, membershipsApi } from './memberships-api';
import { member360Api } from './member-360-api';
import { ptApi } from './pt-api';
import { workoutsApi } from './workouts-api';
import { dietApi } from './diet-api';
import { loyaltyApi } from './loyalty-api';
import { attendanceApi } from './attendance-api';
import { invoicesApi, paymentsApi } from './finance-api';
import { aiApi } from './ai-api';
import type {
  AiUsageResponse,
  AttendanceAccessDecision,
  AttendanceEventRequest,
  AttendanceEventResult,
  AttendanceRecord,
  Branch,
  CreateBranchRequest,
  CreateInvoiceRequest,
  CreateMemberRequest,
  CreateMembershipPlanRequest,
  CreateMembershipRequest,
  CreateOrganizationRequest,
  DietTabResponse,
  Invoice,
  InvoiceDetail,
  InvoiceListItem,
  LifecycleActionRequest,
  ListMembersParams,
  LoginRequest,
  LoginResponse,
  LoyaltyTabResponse,
  Member,
  Member360HeaderResponse,
  Membership,
  MembershipPlan,
  Organization,
  Paginated,
  Payment,
  PlanPerformanceRequest,
  PlanPerformanceResponse,
  PtTabResponse,
  QueryAccessDecisionParams,
  QueryAttendanceRecordsParams,
  QueryInvoiceParams,
  QueryMembershipParams,
  QueryMembershipPlanParams,
  QueryPaymentParams,
  RecordPaymentRequest,
  RegisterRequest,
  RegisterResponse,
  RetentionAnalysisRequest,
  RetentionAnalysisResponse,
  TenantSettings,
  UpdateBranchRequest,
  UpdateMemberRequest,
  UpdateMembershipPlanRequest,
  UpdateMembershipRequest,
  UpdateOrganizationRequest,
  UpdateTenantSettingsRequest,
  VerifyMfaRequest,
  WorkoutsTabResponse,
  AuthTokens,
} from './types';

/**
 * Every resource key is partitioned by the authenticated session and selected
 * organization. The provider also remounts the QueryClient on the same key;
 * this scoping is defence in depth for any code path that keeps a client alive
 * across a transition.
 */
const scopedKey = <T extends readonly unknown[]>(...parts: T) =>
  [getTenantCacheKey(), ...parts] as const;

function useContextQuery<TData, TError>(
  options: UseQueryOptions<TData, TError> & { queryKey: readonly [string, ...unknown[]] },
) {
  const { queryFn, queryKey } = options;
  return useQuery({
    ...options,
    queryFn: typeof queryFn === 'function' ? (context) => {
      assertTenantContext(queryKey[0]);
      return queryFn(context);
    } : queryFn,
  });
}

/** Bind React Query's retained callbacks and retries to the mounted context. */
function useContextMutation<TData, TError, TVariables>(
  options: UseMutationOptions<TData, TError, TVariables> &
    Required<Pick<UseMutationOptions<TData, TError, TVariables>, 'mutationFn'>>,
) {
  const [tenantKey] = useState(getTenantCacheKey);
  const isCurrent = () => getTenantCacheKey() === tenantKey;
  function whenCurrent<Args extends unknown[], Result>(callback?: (...args: Args) => Result) {
    return (...args: Args) => isCurrent() ? callback?.(...args) : undefined;
  }

  const mutation = useMutation<TData, TError, TVariables>({
    ...options,
    mutationFn: async (...args) => {
      assertTenantContext(tenantKey);
      try {
        const data = await options.mutationFn(...args);
        assertTenantContext(tenantKey);
        return data;
      } catch (error) {
        assertTenantContext(tenantKey);
        throw error;
      }
    },
    onMutate: (...args) => {
      assertTenantContext(tenantKey);
      return options.onMutate?.(...args);
    },
    onSuccess: whenCurrent(options.onSuccess),
    onError: whenCurrent(options.onError),
    onSettled: whenCurrent(options.onSettled),
    throwOnError: (error) => isCurrent() && !(error instanceof SessionChangedError) && (
      typeof options.throwOnError === 'function' ? options.throwOnError(error) : !!options.throwOnError
    ),
  });

  function guardCallbacks(
    callbacks?: MutateOptions<TData, TError, TVariables>,
  ): MutateOptions<TData, TError, TVariables> | undefined {
    if (!callbacks) return;
    return {
      onSuccess: whenCurrent(callbacks.onSuccess),
      onError: whenCurrent(callbacks.onError),
      onSettled: whenCurrent(callbacks.onSettled),
    };
  }

  return {
    ...mutation,
    mutate: (variables: TVariables, callbacks?: MutateOptions<TData, TError, TVariables>) => {
      if (isCurrent()) mutation.mutate(variables, guardCallbacks(callbacks));
    },
    mutateAsync: async (variables: TVariables, callbacks?: MutateOptions<TData, TError, TVariables>) => {
      assertTenantContext(tenantKey);
      try {
        const data = await mutation.mutateAsync(variables, guardCallbacks(callbacks));
        assertTenantContext(tenantKey);
        return data;
      } catch (error) {
        assertTenantContext(tenantKey);
        throw error;
      }
    },
  };
}

export const queryKeys = {
  members: {
    get all() {
      return scopedKey('members');
    },
    list: (params: ListMembersParams) => scopedKey('members', 'list', params),
    detail: (id: string) => scopedKey('members', 'detail', id),
  },
  organizations: {
    get all() {
      return scopedKey('organizations');
    },
    detail: (id: string) => scopedKey('organizations', 'detail', id),
  },
  branches: {
    get all() {
      return scopedKey('branches');
    },
    detail: (id: string) => scopedKey('branches', 'detail', id),
  },
  tenantSettings: {
    detail: (orgId: string) => scopedKey('tenant-settings', orgId),
  },
  membershipPlans: {
    get all() {
      return scopedKey('membership-plans');
    },
    list: (params: QueryMembershipPlanParams) =>
      scopedKey('membership-plans', 'list', params),
    detail: (id: string) => scopedKey('membership-plans', 'detail', id),
  },
  memberships: {
    get all() {
      return scopedKey('memberships');
    },
    list: (params: QueryMembershipParams) =>
      scopedKey('memberships', 'list', params),
    detail: (id: string) => scopedKey('memberships', 'detail', id),
    byMember: (memberId: string, params: QueryMembershipParams) =>
      scopedKey('memberships', 'member', memberId, params),
  },
  ai: {
    get all() {
      return scopedKey('ai');
    },
    retentionAnalysis: (orgId: string, params: RetentionAnalysisRequest) =>
      scopedKey('ai', 'retention-analysis', orgId, params),
    planPerformance: (orgId: string, params: PlanPerformanceRequest) =>
      scopedKey('ai', 'plan-performance', orgId, params),
    usage: (orgId: string) => scopedKey('ai', 'usage', orgId),
  },
  attendance: {
    get all() {
      return scopedKey('attendance');
    },
    records: (params: QueryAttendanceRecordsParams) =>
      scopedKey('attendance', 'records', params),
    record: (id: string) => scopedKey('attendance', 'record', id),
    accessDecisions: (params: QueryAccessDecisionParams) =>
      scopedKey('attendance', 'access-decisions', params),
  },
  invoices: {
    get all() {
      return scopedKey('invoices');
    },
    list: (params: QueryInvoiceParams) => scopedKey('invoices', 'list', params),
    detail: (id: string) => scopedKey('invoices', 'detail', id),
  },
  payments: {
    get all() {
      return scopedKey('payments');
    },
    list: (params: QueryPaymentParams) => scopedKey('payments', 'list', params),
    detail: (id: string) => scopedKey('payments', 'detail', id),
  },
  member360: {
    get all() {
      return scopedKey('member-360');
    },
    header: (memberId: string) => scopedKey('member-360', 'header', memberId),
  },
  pt: {
    get all() {
      return scopedKey('pt');
    },
    tab: (memberId: string) => scopedKey('pt', 'tab', memberId),
  },
  workouts: {
    get all() {
      return scopedKey('workouts');
    },
    tab: (memberId: string) => scopedKey('workouts', 'tab', memberId),
  },
  diet: {
    get all() {
      return scopedKey('diet');
    },
    tab: (memberId: string) => scopedKey('diet', 'tab', memberId),
  },
  loyalty: {
    get all() {
      return scopedKey('loyalty');
    },
    tab: (memberId: string) => scopedKey('loyalty', 'tab', memberId),
  },
};

/* ── Auth ──────────────────────────────────────────────────────────────── */

export function useLogin(
  options?: UseMutationOptions<LoginResponse, Error, LoginRequest>,
) {
  return useContextMutation<LoginResponse, Error, LoginRequest>({
    mutationFn: (payload) => authApi.login(payload),
    ...options,
  });
}

export function useRegister(
  options?: UseMutationOptions<RegisterResponse, Error, RegisterRequest>,
) {
  return useContextMutation<RegisterResponse, Error, RegisterRequest>({
    mutationFn: (payload) => authApi.register(payload),
    ...options,
  });
}

export function useVerifyMfa(
  options?: UseMutationOptions<AuthTokens, Error, VerifyMfaRequest>,
) {
  return useContextMutation<AuthTokens, Error, VerifyMfaRequest>({
    mutationFn: (payload) => authApi.verifyMfa(payload),
    ...options,
  });
}

/* ── Members ───────────────────────────────────────────────────────────── */

export function useMembers(
  params: ListMembersParams = {},
  options?: Omit<UseQueryOptions<Paginated<Member>, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Paginated<Member>, Error>({
    queryKey: queryKeys.members.list(params),
    queryFn: () => membersApi.list(params),
    ...options,
  });
}

export function useMember(
  id: string,
  options?: Omit<UseQueryOptions<Member, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Member, Error>({
    queryKey: queryKeys.members.detail(id),
    queryFn: () => membersApi.get(id),
    enabled: !!id,
    ...options,
  });
}

export function useCreateMember(
  options?: UseMutationOptions<Member, Error, CreateMemberRequest>,
) {
  const queryClient = useQueryClient();
  return useContextMutation<Member, Error, CreateMemberRequest>({
    mutationFn: (payload) => membersApi.create(payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.members.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpdateMember(
  options?: UseMutationOptions<
    Member,
    Error,
    { id: string; payload: UpdateMemberRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<Member, Error, { id: string; payload: UpdateMemberRequest }>({
    mutationFn: ({ id, payload }) => membersApi.update(id, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.members.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.members.detail(variables.id),
      });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/* ── Organizations ─────────────────────────────────────────────────────── */

export function useOrganizations(
  options?: Omit<UseQueryOptions<Organization[], Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Organization[], Error>({
    queryKey: queryKeys.organizations.all,
    queryFn: () => organizationsApi.list(),
    ...options,
  });
}

export function useCreateOrganization(
  options?: UseMutationOptions<Organization, Error, CreateOrganizationRequest>,
) {
  const queryClient = useQueryClient();
  return useContextMutation<Organization, Error, CreateOrganizationRequest>({
    mutationFn: (payload) => organizationsApi.create(payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.organizations.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpdateOrganization(
  options?: UseMutationOptions<
    Organization,
    Error,
    { id: string; payload: UpdateOrganizationRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<
    Organization,
    Error,
    { id: string; payload: UpdateOrganizationRequest }
  >({
    mutationFn: ({ id, payload }) => organizationsApi.update(id, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.organizations.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/* ── Branches ──────────────────────────────────────────────────────────── */

export function useBranches(
  options?: Omit<UseQueryOptions<Branch[], Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Branch[], Error>({
    queryKey: queryKeys.branches.all,
    queryFn: () => branchesApi.list(),
    ...options,
  });
}

export function useCreateBranch(
  options?: UseMutationOptions<Branch, Error, CreateBranchRequest>,
) {
  const queryClient = useQueryClient();
  return useContextMutation<Branch, Error, CreateBranchRequest>({
    mutationFn: (payload) => branchesApi.create(payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.branches.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpdateBranch(
  options?: UseMutationOptions<
    Branch,
    Error,
    { id: string; payload: UpdateBranchRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<Branch, Error, { id: string; payload: UpdateBranchRequest }>({
    mutationFn: ({ id, payload }) => branchesApi.update(id, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.branches.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/* ── Tenant settings ───────────────────────────────────────────────────── */

export function useTenantSettings(
  orgId: string,
  options?: Omit<UseQueryOptions<TenantSettings, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<TenantSettings, Error>({
    queryKey: queryKeys.tenantSettings.detail(orgId),
    queryFn: () => tenantSettingsApi.get(orgId),
    enabled: !!orgId,
    ...options,
  });
}

export function useUpdateTenantSettings(
  options?: UseMutationOptions<
    TenantSettings,
    Error,
    { orgId: string; payload: UpdateTenantSettingsRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<
    TenantSettings,
    Error,
    { orgId: string; payload: UpdateTenantSettingsRequest }
  >({
    mutationFn: ({ orgId, payload }) => tenantSettingsApi.update(orgId, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.tenantSettings.detail(variables.orgId),
      });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/* ── Membership Plans ────────────────────────────────────────────────── */

export function useMembershipPlans(
  params: QueryMembershipPlanParams = {},
  options?: Omit<UseQueryOptions<Paginated<MembershipPlan>, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Paginated<MembershipPlan>, Error>({
    queryKey: queryKeys.membershipPlans.list(params),
    queryFn: () => membershipPlansApi.list(params),
    ...options,
  });
}

export function useMembershipPlan(
  id: string,
  options?: Omit<UseQueryOptions<MembershipPlan, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<MembershipPlan, Error>({
    queryKey: queryKeys.membershipPlans.detail(id),
    queryFn: () => membershipPlansApi.get(id),
    enabled: !!id,
    ...options,
  });
}

export function useCreateMembershipPlan(
  options?: UseMutationOptions<MembershipPlan, Error, CreateMembershipPlanRequest>,
) {
  const queryClient = useQueryClient();
  return useContextMutation<MembershipPlan, Error, CreateMembershipPlanRequest>({
    mutationFn: (payload) => membershipPlansApi.create(payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.membershipPlans.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpdateMembershipPlan(
  options?: UseMutationOptions<
    MembershipPlan,
    Error,
    { id: string; payload: UpdateMembershipPlanRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<
    MembershipPlan,
    Error,
    { id: string; payload: UpdateMembershipPlanRequest }
  >({
    mutationFn: ({ id, payload }) => membershipPlansApi.update(id, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.membershipPlans.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.membershipPlans.detail(variables.id),
      });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/* ── Memberships ─────────────────────────────────────────────────────── */

export function useMemberships(
  params: QueryMembershipParams = {},
  options?: Omit<UseQueryOptions<Paginated<Membership>, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Paginated<Membership>, Error>({
    queryKey: queryKeys.memberships.list(params),
    queryFn: () => membershipsApi.list(params),
    ...options,
  });
}

export function useMembership(
  id: string,
  options?: Omit<UseQueryOptions<Membership, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Membership, Error>({
    queryKey: queryKeys.memberships.detail(id),
    queryFn: () => membershipsApi.get(id),
    enabled: !!id,
    ...options,
  });
}

export function useCreateMembership(
  options?: UseMutationOptions<Membership, Error, CreateMembershipRequest>,
) {
  const queryClient = useQueryClient();
  return useContextMutation<Membership, Error, CreateMembershipRequest>({
    mutationFn: (payload) => membershipsApi.create(payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.memberships.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useUpdateMembership(
  options?: UseMutationOptions<
    Membership,
    Error,
    { id: string; payload: UpdateMembershipRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<Membership, Error, { id: string; payload: UpdateMembershipRequest }>({
    mutationFn: ({ id, payload }) => membershipsApi.update(id, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.memberships.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.memberships.detail(variables.id),
      });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/**
 * Generic lifecycle mutation hook for memberships.
 * Supports: pause, resume, freeze, unfreeze, cancel.
 */
export function useMembershipLifecycleAction(
  options?: UseMutationOptions<
    Membership,
    Error,
    { id: string; action: string; payload?: LifecycleActionRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<
    Membership,
    Error,
    { id: string; action: string; payload?: LifecycleActionRequest }
  >({
    mutationFn: ({ id, action, payload }) => {
      switch (action) {
        case 'pause': return membershipsApi.pause(id, payload);
        case 'resume': return membershipsApi.resume(id, payload);
        case 'freeze': return membershipsApi.freeze(id, payload);
        case 'unfreeze': return membershipsApi.unfreeze(id, payload);
        case 'cancel': return membershipsApi.cancel(id, payload);
        default: throw new Error(`Unknown lifecycle action: ${action}`);
      }
    },
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.memberships.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.memberships.detail(variables.id),
      });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/* ── AI ──────────────────────────────────────────────────────────────── */

/**
 * Runs an organization-scoped retention analysis.
 *
 * Modelled as a mutation rather than a query: each call triggers billable AI
 * processing, so it must only ever run from an explicit user action — never on
 * render, and never on a background refetch.
 */
export function useRetentionAnalysis(
  options?: UseMutationOptions<
    RetentionAnalysisResponse,
    Error,
    { orgId: string; payload: RetentionAnalysisRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<
    RetentionAnalysisResponse,
    Error,
    { orgId: string; payload: RetentionAnalysisRequest }
  >({
    mutationFn: ({ orgId, payload }) => aiApi.retentionAnalysis(orgId, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      // Cache the result so the page (or a later usage view) can re-read it
      // without paying for another provider call.
      queryClient.setQueryData(
        queryKeys.ai.retentionAnalysis(variables.orgId, variables.payload),
        data,
      );
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/**
 * Runs an organization-scoped membership-plan performance analysis.
 *
 * Modelled as a mutation rather than a query for the same reason as the
 * retention analysis: each call triggers billable AI processing, so it must
 * only ever run from an explicit user action — never on render, and never on a
 * background refetch.
 */
export function usePlanPerformanceAnalysis(
  options?: UseMutationOptions<
    PlanPerformanceResponse,
    Error,
    { orgId: string; payload: PlanPerformanceRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<
    PlanPerformanceResponse,
    Error,
    { orgId: string; payload: PlanPerformanceRequest }
  >({
    mutationFn: ({ orgId, payload }) => aiApi.planPerformance(orgId, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.setQueryData(
        queryKeys.ai.planPerformance(variables.orgId, variables.payload),
        data,
      );
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}


/**
 * Organization-scoped AI usage/cost summary for operators.
 *
 * Modelled as a QUERY (not a mutation) because it is a free, read-only read of
 * already-recorded telemetry: it never calls the provider and therefore cannot
 * spend budget. It is only fetched when an organization is selected.
 */
export function useAiUsage(
  orgId: string | null,
  options?: Omit<UseQueryOptions<AiUsageResponse, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<AiUsageResponse, Error>({
    ...options,
    queryKey: queryKeys.ai.usage(orgId ?? ''),
    queryFn: () => aiApi.usage(orgId as string),
    enabled: Boolean(orgId) && (options?.enabled ?? true),
  });
}

/* ── Attendance ────────────────────────────────────────────────────────── */

export function useAttendanceRecords(
  params: QueryAttendanceRecordsParams = {},
  options?: Omit<UseQueryOptions<Paginated<AttendanceRecord>, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Paginated<AttendanceRecord>, Error>({
    queryKey: queryKeys.attendance.records(params),
    queryFn: () => attendanceApi.listRecords(params),
    ...options,
  });
}

export function useAttendanceRecord(
  id: string,
  options?: Omit<UseQueryOptions<AttendanceRecord, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<AttendanceRecord, Error>({
    queryKey: queryKeys.attendance.record(id),
    queryFn: () => attendanceApi.getRecord(id),
    enabled: Boolean(id) && (options?.enabled ?? true),
    ...options,
  });
}

export function useAccessDecisions(
  params: QueryAccessDecisionParams = {},
  options?: Omit<
    UseQueryOptions<Paginated<AttendanceAccessDecision>, Error>,
    'queryKey' | 'queryFn'
  >,
) {
  return useContextQuery<Paginated<AttendanceAccessDecision>, Error>({
    queryKey: queryKeys.attendance.accessDecisions(params),
    queryFn: () => attendanceApi.listAccessDecisions(params),
    ...options,
  });
}

/**
 * Check a member in.
 *
 * A refused check-in rejects with an `ApiError` (403) whose details carry the
 * machine-readable `reason` — the desk can then show "membership paused" etc.
 * The attendance queries are invalidated either way, because a refusal also
 * writes an access-decision audit row.
 */
export function useCheckIn(
  options?: UseMutationOptions<AttendanceEventResult, Error, AttendanceEventRequest>,
) {
  const queryClient = useQueryClient();
  return useContextMutation<AttendanceEventResult, Error, AttendanceEventRequest>({
    mutationFn: (payload) => attendanceApi.checkIn(payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useCheckOut(
  options?: UseMutationOptions<AttendanceEventResult, Error, AttendanceEventRequest>,
) {
  const queryClient = useQueryClient();
  return useContextMutation<AttendanceEventResult, Error, AttendanceEventRequest>({
    mutationFn: (payload) => attendanceApi.checkOut(payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/* ── Finance ───────────────────────────────────────────────────────────── */

export function useInvoices(
  params: QueryInvoiceParams = {},
  options?: Omit<
    UseQueryOptions<Paginated<InvoiceListItem>, Error>,
    'queryKey' | 'queryFn'
  >,
) {
  return useContextQuery<Paginated<InvoiceListItem>, Error>({
    queryKey: queryKeys.invoices.list(params),
    queryFn: () => invoicesApi.list(params),
    ...options,
  });
}

export function useInvoice(
  id: string,
  options?: Omit<UseQueryOptions<InvoiceDetail, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<InvoiceDetail, Error>({
    queryKey: queryKeys.invoices.detail(id),
    queryFn: () => invoicesApi.get(id),
    enabled: Boolean(id) && (options?.enabled ?? true),
    ...options,
  });
}

export function useCreateInvoice(
  options?: UseMutationOptions<InvoiceDetail, Error, CreateInvoiceRequest>,
) {
  const queryClient = useQueryClient();
  return useContextMutation<InvoiceDetail, Error, CreateInvoiceRequest>({
    mutationFn: (payload) => invoicesApi.create(payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices.all });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function useVoidInvoice(options?: UseMutationOptions<Invoice, Error, string>) {
  const queryClient = useQueryClient();
  return useContextMutation<Invoice, Error, string>({
    mutationFn: (id) => invoicesApi.void(id),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices.detail(variables) });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

export function usePayments(
  params: QueryPaymentParams = {},
  options?: Omit<UseQueryOptions<Paginated<Payment>, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Paginated<Payment>, Error>({
    queryKey: queryKeys.payments.list(params),
    queryFn: () => paymentsApi.list(params),
    ...options,
  });
}

/**
 * Record a payment against an invoice.
 *
 * Recording money also moves the invoice status (partially_paid / paid), so both
 * the payment and the invoice queries are invalidated.
 */
export function useRecordPayment(
  options?: UseMutationOptions<
    Payment,
    Error,
    { invoiceId: string; payload: RecordPaymentRequest }
  >,
) {
  const queryClient = useQueryClient();
  return useContextMutation<Payment, Error, { invoiceId: string; payload: RecordPaymentRequest }>({
    mutationFn: ({ invoiceId, payload }) => paymentsApi.record(invoiceId, payload),
    ...options,
    onSuccess: (data, variables, onMutateResult, context) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.payments.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.invoices.detail(variables.invoiceId) });
      options?.onSuccess?.(data, variables, onMutateResult, context);
    },
  });
}

/* ── Member 360 (P2-09) ────────────────────────────────────────────────── */

/** Aggregated Member 360 header (P2-01) — fetched on mount by the member page. */
export function useMember360Header(
  memberId: string,
  options?: Omit<UseQueryOptions<Member360HeaderResponse, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Member360HeaderResponse, Error>({
    ...options,
    queryKey: queryKeys.member360.header(memberId),
    queryFn: () => member360Api.getHeader(memberId),
    enabled: Boolean(memberId) && (options?.enabled ?? true),
  });
}

/**
 * The five queries below back the Member 360 tabs (P2-09).
 *
 * Each one is enabled only while its tab is selected — the page passes
 * `enabled: activeTab === '<key>'` — and is then kept for the session:
 * `staleTime` stops a revisit refetching, and `gcTime` keeps the entry even
 * when the tab (or the whole page) is no longer mounted, which the default
 * collection after 5 minutes would otherwise undo mid-session. These are
 * read-only aggregates with no live-update requirement, so an unbounded
 * lifetime is deliberate; either can still be overridden through `options`.
 */

export function useMemberMemberships(
  memberId: string,
  params: QueryMembershipParams = {},
  options?: Omit<UseQueryOptions<Paginated<Membership>, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<Paginated<Membership>, Error>({
    staleTime: Infinity,
    gcTime: Infinity,
    ...options,
    queryKey: queryKeys.memberships.byMember(memberId, params),
    queryFn: () => membershipsApi.findByMember(memberId, params),
    enabled: Boolean(memberId) && (options?.enabled ?? true),
  });
}

export function useMemberPtTab(
  memberId: string,
  options?: Omit<UseQueryOptions<PtTabResponse, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<PtTabResponse, Error>({
    staleTime: Infinity,
    gcTime: Infinity,
    ...options,
    queryKey: queryKeys.pt.tab(memberId),
    queryFn: () => ptApi.getTab(memberId),
    enabled: Boolean(memberId) && (options?.enabled ?? true),
  });
}

export function useMemberWorkoutsTab(
  memberId: string,
  options?: Omit<UseQueryOptions<WorkoutsTabResponse, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<WorkoutsTabResponse, Error>({
    staleTime: Infinity,
    gcTime: Infinity,
    ...options,
    queryKey: queryKeys.workouts.tab(memberId),
    queryFn: () => workoutsApi.getTab(memberId),
    enabled: Boolean(memberId) && (options?.enabled ?? true),
  });
}

export function useMemberDietTab(
  memberId: string,
  options?: Omit<UseQueryOptions<DietTabResponse, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<DietTabResponse, Error>({
    staleTime: Infinity,
    gcTime: Infinity,
    ...options,
    queryKey: queryKeys.diet.tab(memberId),
    queryFn: () => dietApi.getTab(memberId),
    enabled: Boolean(memberId) && (options?.enabled ?? true),
  });
}

export function useMemberLoyaltyTab(
  memberId: string,
  options?: Omit<UseQueryOptions<LoyaltyTabResponse, Error>, 'queryKey' | 'queryFn'>,
) {
  return useContextQuery<LoyaltyTabResponse, Error>({
    staleTime: Infinity,
    gcTime: Infinity,
    ...options,
    queryKey: queryKeys.loyalty.tab(memberId),
    queryFn: () => loyaltyApi.getTab(memberId),
    enabled: Boolean(memberId) && (options?.enabled ?? true),
  });
}
