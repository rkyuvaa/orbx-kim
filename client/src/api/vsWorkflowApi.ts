import { baseApi } from './baseApi';
import type {
  VSBreakdownRequest,
  VSBreakdownRequestCreate,
  VSControlTowerResponse,
  VSCustomerUpdate,
  VSDeliveryHandover,
  VSDiagnosticSOPRun,
  VSDiagnosticSOPTemplate,
  VSDowntimeSupportReview,
  VSEstimateLine,
  VSFailedPartReturn,
  VSJobCardFIR,
  VSOEMEscalation,
  VSOEMInspection,
  VSPDIRCheck,
  VSPartDispatch,
  VSPartReservation,
  VSPartSourcingRequest,
  VSRCA8DAction,
  VSRepairExecution,
  VSServiceEstimate,
  VSSupplierNPDReview,
  VSTechnicalApproval,
  VSWarrantyAssessment,
  VSWorkflowCase,
  VSWorkflowSLAAlert,
  VSWorkflowSettings,
} from '@/types/vsWorkflow';

const WF_BASE = '/vehicle-service/workflow';

export const vsWorkflowApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    uploadVSWorkflowEvidence: build.mutation<{ url: string; filename: string; size: number }, FormData>({
      query: (body) => ({ url: `${WF_BASE}/files/upload`, method: 'POST', body }),
    }),

    // Settings & SOP Templates
    getVSWorkflowSettings: build.query<VSWorkflowSettings, void>({
      query: () => ({ url: `${WF_BASE}/settings` }),
      providesTags: ['VSWorkflowSettings'],
    }),
    updateVSWorkflowSettings: build.mutation<VSWorkflowSettings, Partial<VSWorkflowSettings>>({
      query: (body) => ({ url: `${WF_BASE}/settings`, method: 'PUT', body }),
      invalidatesTags: ['VSWorkflowSettings', 'VSControlTower'],
    }),

    getVSSOPTemplates: build.query<VSDiagnosticSOPTemplate[], { active_only?: boolean } | void>({
      query: (params) => {
        const p = params || {};
        const qs = p.active_only ? '?active_only=true' : '';
        return { url: `${WF_BASE}/sop-templates${qs}` };
      },
      providesTags: ['VSSOPTemplates'],
    }),
    createVSSOPTemplate: build.mutation<VSDiagnosticSOPTemplate, Partial<VSDiagnosticSOPTemplate>>({
      query: (body) => ({ url: `${WF_BASE}/sop-templates`, method: 'POST', body }),
      invalidatesTags: ['VSSOPTemplates'],
    }),
    updateVSSOPTemplate: build.mutation<VSDiagnosticSOPTemplate, { id: number; body: Partial<VSDiagnosticSOPTemplate> }>({
      query: ({ id, body }) => ({ url: `${WF_BASE}/sop-templates/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['VSSOPTemplates'],
    }),

    // Stage 1 & 2: Breakdown Intake & FIR
    getVSBreakdownRequests: build.query<VSBreakdownRequest[], { stage?: string } | void>({
      query: (params) => {
        const p = params || {};
        return { url: `${WF_BASE}/breakdown-requests${p.stage ? `?stage=${encodeURIComponent(p.stage)}` : ''}` };
      },
      providesTags: ['VSBreakdownRequests'],
    }),
    createVSBreakdownRequest: build.mutation<VSBreakdownRequest, VSBreakdownRequestCreate>({
      query: (body) => ({ url: `${WF_BASE}/breakdown-requests`, method: 'POST', body }),
      invalidatesTags: ['VSBreakdownRequests', 'VSControlTower'],
    }),
    createVSJobCardAndFIR: build.mutation<
      { breakdown_request: VSBreakdownRequest; complaint_id: number; complaint_no: string; fir: VSJobCardFIR },
      { requestId: number; body: Record<string, any> }
    >({
      query: ({ requestId, body }) => ({
        url: `${WF_BASE}/breakdown-requests/${requestId}/create-job-card`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['VSBreakdownRequests', 'VSControlTower', 'VSComplaints', 'VSWorkflowCase'],
    }),
    upsertVSFIR: build.mutation<VSJobCardFIR, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/fir`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        { type: 'VSWorkflowCase', id: complaintId },
        'VSControlTower',
      ],
    }),

    // Aggregated Case View
    getVSWorkflowCase: build.query<VSWorkflowCase, number>({
      query: (complaintId) => ({ url: `${WF_BASE}/cases/${complaintId}` }),
      providesTags: (_r, _e, complaintId) => [{ type: 'VSWorkflowCase', id: complaintId }],
    }),

    // Stage 3: Diagnosis SOP
    saveVSDiagnosis: build.mutation<VSDiagnosticSOPRun, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/diagnosis`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),
    decideVSDiagnosis: build.mutation<
      { diagnosis: VSDiagnosticSOPRun; oem_escalation?: VSOEMEscalation | null },
      { complaintId: number; body: Record<string, any> }
    >({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/diagnosis/decide`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),

    // Stage 4: OEM Escalation
    saveVSOEMEscalation: build.mutation<VSOEMEscalation, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/oem-escalation`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),

    // Stage 5: Warranty Decision
    saveVSWarranty: build.mutation<VSWarrantyAssessment, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/warranty`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),

    // Stage 6: Estimate & Consent
    saveVSEstimate: build.mutation<
      VSServiceEstimate,
      { complaintId: number; body: { lines: VSEstimateLine[]; send_to_customer?: boolean; create_new?: boolean } }
    >({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/estimate`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),
    recordVSEstimateConsent: build.mutation<
      VSServiceEstimate,
      { estimateId: number; complaintId: number; body: Record<string, any> }
    >({
      query: ({ estimateId, body }) => ({ url: `${WF_BASE}/estimates/${estimateId}/consent`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),

    // Stage 7: HO Technical Approval
    requestVSHOApproval: build.mutation<VSTechnicalApproval, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/ho-approval`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),
    decideVSHOApproval: build.mutation<
      VSTechnicalApproval,
      { approvalId: number; complaintId: number; body: { decision: 'APPROVED' | 'REJECTED'; comments?: string } }
    >({
      query: ({ approvalId, body }) => ({ url: `${WF_BASE}/ho-approval/${approvalId}/decide`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),

    // Stage 8 & 9: Parts, Sourcing & Dispatch
    checkAndReserveVSParts: build.mutation<
      { reservations: VSPartReservation[]; sourcing_requests: VSPartSourcingRequest[] },
      { complaintId: number; body: { items: Record<string, any>[] } }
    >({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/parts/check-and-reserve`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower', 'InvStock'],
    }),
    updateVSSourcing: build.mutation<VSPartSourcingRequest, { sourcingId: number; complaintId: number; body: Record<string, any> }>({
      query: ({ sourcingId, body }) => ({ url: `${WF_BASE}/sourcing/${sourcingId}`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),
    createVSDispatch: build.mutation<VSPartDispatch, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/parts/dispatch`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),
    updateVSDispatch: build.mutation<VSPartDispatch, { complaintId: number; dispatchId: number; body: Record<string, any> }>({
      query: ({ complaintId, dispatchId, body }) => ({
        url: `${WF_BASE}/cases/${complaintId}/parts/dispatch/${dispatchId}`,
        method: 'PATCH',
        body,
      }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),

    // Stage 10: >48h Downtime Support & Joint Loaner Approval
    saveVSDowntimeSupport: build.mutation<VSDowntimeSupportReview, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/downtime-support`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),
    approveVSLoanerJointly: build.mutation<
      VSDowntimeSupportReview,
      { complaintId: number; body: { slot: 1 | 2; decision: 'APPROVED' | 'REJECTED'; notes?: string } }
    >({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/downtime-support/loaner-approve`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),

    // Stage 11-13: Repair, PDIR, Delivery & Closure
    saveVSRepair: build.mutation<VSRepairExecution, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/repair`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower', 'VSVehicles'],
    }),
    saveVSPDIR: build.mutation<VSPDIRCheck, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/pdir`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),
    deliverAndCloseVSJobCard: build.mutation<
      { delivery_handover: VSDeliveryHandover; breakdown_request: VSBreakdownRequest },
      { complaintId: number; body: Record<string, any> }
    >({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/deliver-and-close`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        { type: 'VSWorkflowCase', id: complaintId },
        'VSControlTower',
        'VSBreakdownRequests',
        'VSComplaints',
      ],
    }),

    // Stage 14 & 15: Independent Failed-Part Return, OEM Inspection, RCA/8D & Supplier/NPD
    getVSFailedPartReturns: build.query<VSFailedPartReturn[], { status?: string } | void>({
      query: (params) => {
        const p = params || {};
        return { url: `${WF_BASE}/failed-part-returns${p.status ? `?status=${encodeURIComponent(p.status)}` : ''}` };
      },
      providesTags: ['VSFailedPartReturns'],
    }),
    createVSFailedPartReturn: build.mutation<VSFailedPartReturn, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/failed-part-returns`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        { type: 'VSWorkflowCase', id: complaintId },
        'VSFailedPartReturns',
        'VSControlTower',
      ],
    }),
    updateVSFailedPartReturn: build.mutation<VSFailedPartReturn, { returnId: number; complaintId?: number; body: Record<string, any> }>({
      query: ({ returnId, body }) => ({ url: `${WF_BASE}/failed-part-returns/${returnId}`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        ...(complaintId ? [{ type: 'VSWorkflowCase' as const, id: complaintId }] : []),
        'VSFailedPartReturns',
        'VSControlTower',
      ],
    }),
    saveVSOEMInspection: build.mutation<VSOEMInspection, { returnId: number; complaintId?: number; body: Record<string, any> }>({
      query: ({ returnId, body }) => ({ url: `${WF_BASE}/failed-part-returns/${returnId}/inspection`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        ...(complaintId ? [{ type: 'VSWorkflowCase' as const, id: complaintId }] : []),
        'VSFailedPartReturns',
        'VSControlTower',
      ],
    }),

    getVSRCA8DActions: build.query<VSRCA8DAction[], { status?: string } | void>({
      query: (params) => {
        const p = params || {};
        return { url: `${WF_BASE}/rca-8d${p.status ? `?status=${encodeURIComponent(p.status)}` : ''}` };
      },
      providesTags: ['VSRCA8DActions'],
    }),
    createVSRCA8DAction: build.mutation<VSRCA8DAction, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/rca-8d`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        { type: 'VSWorkflowCase', id: complaintId },
        'VSRCA8DActions',
        'VSControlTower',
      ],
    }),
    updateVSRCA8DAction: build.mutation<VSRCA8DAction, { actionId: number; complaintId?: number; body: Record<string, any> }>({
      query: ({ actionId, body }) => ({ url: `${WF_BASE}/rca-8d/${actionId}`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        ...(complaintId ? [{ type: 'VSWorkflowCase' as const, id: complaintId }] : []),
        'VSRCA8DActions',
        'VSControlTower',
      ],
    }),
    saveVSSupplierNPDReview: build.mutation<VSSupplierNPDReview, { actionId: number; complaintId?: number; body: Record<string, any> }>({
      query: ({ actionId, body }) => ({ url: `${WF_BASE}/rca-8d/${actionId}/supplier-npd`, method: 'PUT', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        ...(complaintId ? [{ type: 'VSWorkflowCase' as const, id: complaintId }] : []),
        'VSRCA8DActions',
        'VSControlTower',
      ],
    }),

    // Stage 16: Customer Updates, SLA & Control Tower
    logVSCustomerUpdate: build.mutation<VSCustomerUpdate, { complaintId: number; body: Record<string, any> }>({
      query: ({ complaintId, body }) => ({ url: `${WF_BASE}/cases/${complaintId}/customer-updates`, method: 'POST', body }),
      invalidatesTags: (_r, _e, { complaintId }) => [{ type: 'VSWorkflowCase', id: complaintId }, 'VSControlTower'],
    }),
    evaluateVSSLAs: build.mutation<VSWorkflowSLAAlert[], void>({
      query: () => ({ url: `${WF_BASE}/sla/evaluate`, method: 'POST' }),
      invalidatesTags: ['VSControlTower', 'VSWorkflowCase'],
    }),
    acknowledgeVSSLAAlert: build.mutation<VSWorkflowSLAAlert, { alertId: number; complaintId?: number }>({
      query: ({ alertId }) => ({ url: `${WF_BASE}/sla/alerts/${alertId}/acknowledge`, method: 'POST' }),
      invalidatesTags: (_r, _e, { complaintId }) => [
        ...(complaintId ? [{ type: 'VSWorkflowCase' as const, id: complaintId }] : []),
        'VSControlTower',
      ],
    }),
    getVSControlTower: build.query<
      VSControlTowerResponse,
      { search?: string; stage?: string; filter_flag?: string } | void
    >({
      query: (params) => {
        const p = params || {};
        const sp = new URLSearchParams();
        if (p.search) sp.set('search', p.search);
        if (p.stage) sp.set('stage', p.stage);
        if (p.filter_flag) sp.set('filter_flag', p.filter_flag);
        const qs = sp.toString();
        return { url: `${WF_BASE}/control-tower${qs ? `?${qs}` : ''}` };
      },
      providesTags: ['VSControlTower'],
    }),
  }),
});

export const {
  useUploadVSWorkflowEvidenceMutation,
  useGetVSWorkflowSettingsQuery,
  useUpdateVSWorkflowSettingsMutation,
  useGetVSSOPTemplatesQuery,
  useCreateVSSOPTemplateMutation,
  useUpdateVSSOPTemplateMutation,
  useGetVSBreakdownRequestsQuery,
  useCreateVSBreakdownRequestMutation,
  useCreateVSJobCardAndFIRMutation,
  useUpsertVSFIRMutation,
  useGetVSWorkflowCaseQuery,
  useSaveVSDiagnosisMutation,
  useDecideVSDiagnosisMutation,
  useSaveVSOEMEscalationMutation,
  useSaveVSWarrantyMutation,
  useSaveVSEstimateMutation,
  useRecordVSEstimateConsentMutation,
  useRequestVSHOApprovalMutation,
  useDecideVSHOApprovalMutation,
  useCheckAndReserveVSPartsMutation,
  useUpdateVSSourcingMutation,
  useCreateVSDispatchMutation,
  useUpdateVSDispatchMutation,
  useSaveVSDowntimeSupportMutation,
  useApproveVSLoanerJointlyMutation,
  useSaveVSRepairMutation,
  useSaveVSPDIRMutation,
  useDeliverAndCloseVSJobCardMutation,
  useGetVSFailedPartReturnsQuery,
  useCreateVSFailedPartReturnMutation,
  useUpdateVSFailedPartReturnMutation,
  useSaveVSOEMInspectionMutation,
  useGetVSRCA8DActionsQuery,
  useCreateVSRCA8DActionMutation,
  useUpdateVSRCA8DActionMutation,
  useSaveVSSupplierNPDReviewMutation,
  useLogVSCustomerUpdateMutation,
  useEvaluateVSSLAsMutation,
  useAcknowledgeVSSLAAlertMutation,
  useGetVSControlTowerQuery,
} = vsWorkflowApi;
